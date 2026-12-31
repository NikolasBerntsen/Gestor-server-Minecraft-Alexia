import { vm } from '../ayudante.js';
import { CONFIG, PUERTOS, SERVIDORES } from '../config.js';
import { AppError } from '../errores.js';
import { exclusiva, lanzar, tareaDe } from '../tareas.js';
import { armarCompose, OPCIONES_INICIALES, validarMemoria, validarOpciones } from './compose.js';
import { modComandos, modInventarios, modsRecetas, versionSkins } from './modrinth.js';
import { comparar, resolver } from './versiones.js';

const MINUTOS = 60 * 1000;

let ultimo = null;
let pidiendo = null;

export function buscar(id) {
  if (!Object.hasOwn(SERVIDORES, id)) throw new AppError('Ese servidor no existe.', 404);
  return SERVIDORES[id];
}

// También descarta la lectura en curso: pudo empezar antes del cambio.
export const olvidarEstado = () => {
  ultimo = null;
  pidiendo = null;
};

async function leerVm() {
  if (ultimo && Date.now() - ultimo.cuando < 3000) return ultimo.datos;
  if (pidiendo) return pidiendo;
  const lectura = vm('estado', { servidores: Object.keys(SERVIDORES) }, { timeout: 40000 });
  pidiendo = lectura;
  try {
    const datos = await lectura;
    if (pidiendo === lectura) ultimo = { datos, cuando: Date.now() };
    return datos;
  } finally {
    if (pidiendo === lectura) pidiendo = null;
  }
}

export async function verEstado() {
  const datos = await leerVm();
  return {
    vm: { ...datos.vm, host: CONFIG.ssh.host },
    servidores: datos.servidores.map((s) => ({
      ...SERVIDORES[s.id],
      ...s,
      direccion: CONFIG.ssh.host,
      puertos: PUERTOS,
      crossplay: esCrossplay(SERVIDORES[s.id], s.config),
      opciones: { ...OPCIONES_INICIALES, ...s.config?.opciones },
      tarea: tareaDe(s.id),
    })),
  };
}

export function leerDeNuevo() {
  olvidarEstado();
  return leerVm();
}

const esCrossplay = (servidor, config) =>
  servidor.tipo === 'fabric' || (servidor.tipo === 'vanilla' && Boolean(config?.crossplay));

// Los que van solo con Fabric: dónde se guarda, cómo se marca si ya había uno puesto a mano, sus ids y quién lo busca.
const DE_FABRIC = [
  ['recetas', 'recetasPropio', ['jei', 'mezz_config'], (v) => modsRecetas(v)],
  ['comandosMod', 'comandosPropio', ['melius-commands'], (v) => modComandos(v)],
  ['inventariosMod', 'inventariosPropio', ['invview'], (v) => modInventarios(v)],
];

/** Mods que pone el gestor. Si ya hay uno puesto a mano no se agrega otro, porque dos no pueden convivir. */
async function buscarAgregados(id, minecraft, actual) {
  const { tipo } = buscar(id);
  const puestos = tipo === 'vanilla' ? [] : (await vm('mods', { id })).filter((m) => m.activo);
  const aMano = (ids, nuestros) => puestos.some((m) => ids.includes(m.id) && !nuestros.includes(m.archivo));
  const skinsPropio = aMano(['skinrestorer', 'skinsrestorer'], [actual?.skinsArchivo]);
  const sinSkins = { skinsMod: null, skinsArchivo: null };
  // Sin respuesta de Modrinth el servidor funciona igual, y se vuelve a buscar al prenderlo.
  const [skins, ...resto] = await Promise.all([
    skinsPropio ? sinSkins : versionSkins(minecraft, tipo === 'forge' ? 'forge' : 'fabric').catch(() => sinSkins),
    ...DE_FABRIC.map(async ([campo, marca, ids, traer]) => {
      const propio = tipo === 'forge' || aMano(ids, actual?.[campo]?.archivos ?? []);
      return { [campo]: propio ? null : await traer(minecraft).catch(() => null), [marca]: propio };
    }),
  ]);
  return Object.assign({ ...skins, skinsPropio }, ...resto);
}

/** Suma los mods del gestor que falten y las opciones nuevas, sin cambiar la versión de los que ya están. */
async function completar(id, config) {
  const completo = buscar(id).tipo === 'vanilla' && config.skinsMod && DE_FABRIC.every(([campo]) => config[campo]);
  const nuevo = completo ? {} : await buscarAgregados(id, config.minecraft, config);
  if (config.skinsMod && !nuevo.skinsPropio) Object.assign(nuevo, { skinsMod: config.skinsMod, skinsArchivo: config.skinsArchivo });
  for (const [campo, marca] of DE_FABRIC) if (config[campo] && !nuevo[marca]) nuevo[campo] = config[campo];
  return { ...config, ...nuevo, opciones: { ...OPCIONES_INICIALES, ...config.opciones } };
}

/** Antes de prender, aplica lo que haya cambiado en el gestor. */
async function ponerAlDia(id) {
  const { config } = (await leerDeNuevo()).servidores.find((s) => s.id === id);
  if (config) await escribirConfig(id, await completar(id, config));
}

export async function armarConfig(id, pedido, actual) {
  const servidor = buscar(id);
  const minecraft = String(pedido.minecraft || '');
  const forge = servidor.tipo === 'forge' ? String(pedido.forge || '') : null;
  const crossplay = esCrossplay(servidor, pedido);
  const { java } = await resolver(crossplay ? 'fabric' : servidor.tipo, minecraft, forge, actual?.crossplay && actual.minecraft);
  return {
    minecraft,
    forge,
    java,
    crossplay,
    consolas: crossplay && Boolean(pedido.consolas),
    ...await buscarAgregados(id, minecraft, actual),
    memoria: validarMemoria(pedido.memoria ?? servidor.memoria),
    opciones: validarOpciones({ ...OPCIONES_INICIALES, ...actual?.opciones, ...pedido.opciones }),
  };
}

export async function escribirConfig(id, config) {
  await vm('guardar_config', { id, config, compose: armarCompose(buscar(id), config, CONFIG.eula) });
  olvidarEstado();
}

export function validarCambio(actual, config, pedido) {
  const cambia = actual.config && (actual.config.minecraft !== config.minecraft || actual.config.forge !== config.forge);
  if (cambia && !['apagado', 'fallando'].includes(actual.estado)) {
    throw new AppError('Apagá el servidor antes de cambiar la versión.', 409);
  }
  if (cambia && actual.hay_mundo && comparar(config.minecraft, actual.config.minecraft) < 0 && pedido.aceptoBajar !== true) {
    throw new AppError('Minecraft no puede abrir un mundo con una versión más vieja que la que lo creó.', 409);
  }
  return cambia;
}

/** Guarda versión y opciones. Con un mundo ya creado, cambiar la versión hace antes un backup completo. */
export async function configurar(id, pedido) {
  buscar(id);
  const inicial = (await leerDeNuevo()).servidores.find((s) => s.id === id);
  const config = await armarConfig(id, pedido, inicial.config);
  // Otra tarea pudo completar una restauración durante la consulta de versiones.
  const actual = (await leerVm()).servidores.find((s) => s.id === id);
  const cambia = validarCambio(actual, config, pedido);
  return lanzar(id, 'Guardando los ajustes', async (avisar) => {
    if (cambia && actual.hay_mundo) {
      await vm('backup_crear', { id, tipo: 'completo', nombre: `antes-de-${config.minecraft}` }, { timeout: 60 * MINUTOS, avisar });
    }
    await escribirConfig(id, config);
    return { reiniciar: ['prendido', 'arrancando'].includes(actual.estado), faltaSkins: !config.skinsMod && !config.skinsPropio };
  });
}

export async function prender(id, { apagarOtros = false } = {}) {
  buscar(id);
  const { servidores } = await leerDeNuevo();
  const propio = servidores.find((s) => s.id === id);
  if (!propio.config) throw new AppError('Primero elegí la versión en Ajustes.', 409);
  const otros = servidores.filter((s) => s.id !== id && s.estado !== 'apagado');
  if (otros.length && !apagarOtros) {
    throw new AppError(`${buscar(otros[0].id).nombre} está prendido y los dos usan la misma dirección. Apagalo primero.`, 409);
  }
  const apagar = otros.map((s) => s.id);
  const ocupado = Object.keys(SERVIDORES).find((o) => o !== id && tareaDe(o));
  if (ocupado) throw new AppError(`Esperá: ${buscar(ocupado).nombre} está ocupado con otra tarea.`, 409);
  return conEstado(id, 'Prendiendo', async (avisar) => {
    await ponerAlDia(id);
    return vm('prender', { id, apagar }, { timeout: 20 * MINUTOS, avisar });
  }, apagar);
}

export const apagar = (id) =>
  conEstado(id, 'Apagando', (avisar) => vm('apagar', { id }, { timeout: 4 * MINUTOS, avisar }));

export const reiniciar = (id) =>
  conEstado(id, 'Reiniciando', async (avisar) => {
    await vm('apagar', { id }, { timeout: 4 * MINUTOS, avisar });
    await ponerAlDia(id);
    await vm('prender', { id }, { timeout: 20 * MINUTOS, avisar });
  });

/** Lanza una tarea y descarta el estado guardado cuando termina. */
export function conEstado(id, titulo, trabajo, otros) {
  buscar(id);
  return lanzar(id, titulo, (avisar) => trabajo(avisar).finally(olvidarEstado), otros);
}

export function verIcono(id) {
  buscar(id);
  return vm('icono', { id });
}

/** `png` es la imagen de 64x64 en base64, o null para volver a la de siempre. */
export function guardarIcono(id, png) {
  buscar(id);
  if (png !== null && !/^[A-Za-z0-9+/]{1,60000}={0,2}$/.test(png)) throw new AppError('La imagen no es válida.');
  return exclusiva(id, 'Cambiando la foto', () => vm('icono_guardar', { id, png }));
}

export function verComandos(id) {
  buscar(id);
  return vm('comandos', { id });
}

/** Da o saca el permiso para usar comandos en el juego a los jugadores elegidos. */
export function guardarComandos(id, { activo, nombres, avisar }) {
  buscar(id);
  if (!Array.isArray(nombres) || nombres.length > 100 || nombres.some((n) => typeof n !== 'string' || !/^[.*]?\w{1,16}$/.test(n))) {
    throw new AppError('Hay un nombre de jugador que no es válido.');
  }
  return exclusiva(id, 'Cambiando los comandos', () =>
    vm('comandos_guardar', { id, activo: Boolean(activo), nombres, avisar: Boolean(avisar) }, { timeout: 5 * MINUTOS }));
}

export function verReglas(id) {
  buscar(id);
  return vm('reglas', { id });
}

/** Cambia reglas con el servidor prendido. `dormir`: cuántos van a la cama. `limpieza`: cada cuánto se borran los ítems del piso. */
export function guardarReglas(id, { cambios = {}, dormir = null, limpieza = null, tpa = null, waypoints = null }) {
  buscar(id);
  const pares = Object.entries(cambios);
  if (pares.length > 200 || pares.some(([n, v]) => !/^[\w.:/-]{1,100}$/.test(n) || !/^(true|false|-?\d{1,10})$/.test(v))) {
    throw new AppError('Hay una regla que no es válida.');
  }
  if (dormir && !(['mitad', 'fija', 'porcentaje'].includes(dormir.tipo) && (dormir.tipo === 'mitad' || (Number.isInteger(dormir.cuantos) && dormir.cuantos >= 1 && dormir.cuantos <= 100)))) {
    throw new AppError('Elegí cuántos tienen que dormir, entre 1 y 100.');
  }
  if (limpieza && limpieza.activo && !(Number.isInteger(limpieza.horas) && limpieza.horas >= 1 && limpieza.horas <= 168)) {
    throw new AppError('Elegí cada cuántas horas se limpia, entre 1 y 168.');
  }
  return exclusiva(id, 'Cambiando las reglas', () => vm('reglas_guardar', {
    id, cambios, dormir, limpieza, tpa: tpa && { activo: Boolean(tpa.activo) }, waypoints: waypoints && { activo: Boolean(waypoints.activo) },
  }, { timeout: 3 * MINUTOS }));
}

export function verReinicios(id) {
  buscar(id);
  return vm('reinicios', { id });
}

/** Horas de Argentina ("06:00") en que la VM reinicia el servidor sola, aunque el gestor esté cerrado. */
export function guardarReinicios(id, { horas }) {
  buscar(id);
  if (!Array.isArray(horas) || horas.length > 6 || horas.some((x) => typeof x !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(x))) {
    throw new AppError('Elegí hasta 6 horarios válidos.');
  }
  return exclusiva(id, 'Programando los reinicios', () => vm('reinicios_guardar', { id, horas: [...new Set(horas)].sort() }));
}

/** Cambia solo las opciones recibidas. Con un reinicio programado no hace falta nada más. */
export function guardarOpciones(id, cambios) {
  buscar(id);
  return exclusiva(id, 'Guardando las opciones', async () => {
    const { config, estado } = (await leerDeNuevo()).servidores.find((s) => s.id === id);
    if (!config) throw new AppError('Primero elegí la versión en Ajustes.', 409);
    const nuevo = await completar(id, config);
    await escribirConfig(id, { ...nuevo, opciones: validarOpciones({ ...nuevo.opciones, ...cambios }) });
    return { reiniciar: ['prendido', 'arrancando'].includes(estado) };
  });
}

export function enviarComando(id, comando) {
  buscar(id);
  const limpio = String(comando ?? '').replace(/[\r\n\0]/g, ' ').trim().replace(/^\//, '');
  if (!limpio || limpio.length > 1000) throw new AppError('Escribí un comando.');
  return vm('comando', { id, comando: limpio }, { timeout: 40000 });
}
