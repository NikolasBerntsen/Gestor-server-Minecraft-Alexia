import crypto from 'node:crypto';
import { vm } from '../ayudante.js';
import { CONFIG } from '../config.js';
import { AppError } from '../errores.js';
import { bajar, subir } from '../ssh.js';
import { exclusiva } from '../tareas.js';
import { buscarMods, conDependencias, DEL_CROSSPLAY, equivalentes, identificar } from './modrinth.js';
import { validarOpciones } from './compose.js';
import { armarConfig, buscar, conEstado, escribirConfig, leerDeNuevo, validarCambio, verEstado } from './servidores.js';

const HORA = 60 * 60 * 1000;
const UUID = /^[0-9a-f-]{36}$/;

function validarSubida(subida) {
  if (!UUID.test(subida || '')) throw new AppError('Falta el archivo subido.');
  return subida;
}

function conMods(id) {
  const { tipo } = buscar(id);
  if (tipo === 'vanilla') throw new AppError('El servidor Vanilla no usa mods.');
  return tipo;
}

function listaArchivos(archivos) {
  if (!Array.isArray(archivos) || !archivos.length || archivos.some((a) => typeof a !== 'string')) {
    throw new AppError('Elegí al menos un mod.');
  }
  return archivos;
}

/** Recibe un archivo del navegador y lo pasa directo a la VM, sin guardarlo en la PC. */
export async function recibir(nombre, subida, origen) {
  if (!nombre || /[/\\\0]/.test(nombre) || nombre.startsWith('.') || nombre.length > 200) {
    throw new AppError('El nombre del archivo no es válido.');
  }
  const id = subida ? validarSubida(subida) : crypto.randomUUID();
  await vm('subida_crear', { subida: id });
  await subir(origen, `${CONFIG.carpetaVm}/.subidas/${id}/${nombre}`);
  return { subida: id };
}

export const descartar = (subida) => vm('subida_borrar', { subida: validarSubida(subida) });

/** En crossplay suma a cada mod si un jugador de Bedrock puede entrar con él. */
export async function verMods(id) {
  const tipo = conMods(id);
  const mods = await vm('mods', { id, huellas: tipo === 'fabric' });
  const { config } = (await verEstado()).servidores.find((s) => s.id === id);
  const nuestros = [config?.skinsArchivo, ...(config?.recetas?.archivos ?? []), ...(config?.comandosMod?.archivos ?? []), ...(config?.inventariosMod?.archivos ?? [])];
  if (tipo !== 'fabric') return mods.map((m) => ({ ...m, propio: nuestros.includes(m.archivo) }));
  const conocidos = await identificar(mods.map((m) => m.sha1)).catch(() => ({}));
  return mods.map((m) => ({
    ...m,
    propio: DEL_CROSSPLAY.includes(m.id) || m.id === 'geyser-fabric' || nuestros.includes(m.archivo),
    proyecto: conocidos[m.sha1]?.proyecto,
    bedrock: m.solo_cliente ? 'no' : conocidos[m.sha1]?.bedrock ?? 'duda',
  }));
}

/** Desactiva los mods que obligan a cada jugador a tenerlos: con ellos Bedrock no entra. */
async function sacarIncompatibles(id) {
  if (buscar(id).tipo !== 'fabric') return [];
  const malos = (await verMods(id)).filter((m) => m.activo && !m.propio && m.bedrock === 'no');
  if (malos.length) await vm('mods_activar', { id, archivos: malos.map((m) => m.archivo), activo: false });
  return malos.map((m) => m.titulo || m.archivo);
}

async function minecraftCrossplay(id) {
  if (conMods(id) !== 'fabric') throw new AppError('Esto es solo para el modo crossplay.');
  const { servidores } = await verEstado();
  const { config } = servidores.find((s) => s.id === id);
  if (!config) throw new AppError('Primero elegí la versión en Ajustes.', 409);
  return config.minecraft;
}

export const buscarCompatibles = async (id, texto) => buscarMods(texto, await minecraftCrossplay(id));

export async function instalarCompatibles(id, proyectos) {
  const minecraft = await minecraftCrossplay(id);
  if (!Array.isArray(proyectos) || !proyectos.length || proyectos.some((p) => !/^\w{8}$/.test(p))) throw new AppError('Elegí al menos un mod.');
  return conEstado(id, 'Instalando mods', async (avisar) => {
    const puestos = (await verMods(id)).filter((m) => m.activo).map((m) => m.proyecto).filter(Boolean);
    const archivos = await conDependencias(proyectos, minecraft, puestos);
    if (!archivos.length) return { agregados: [] };
    return vm('mods_bajar', { id, tipo: 'fabric', subida: crypto.randomUUID(), archivos }, { timeout: HORA, avisar });
  });
}

/** Revisa los mods del modo Solo Java y dice cuáles existen para crossplay. */
export async function compararConJava(id) {
  const minecraft = await minecraftCrossplay(id);
  const mods = (await vm('mods', { id: 'modeado', huellas: true })).filter((m) => m.activo);
  const conocidos = await identificar(mods.map((m) => m.sha1));
  const lista = await equivalentes([...new Set(Object.values(conocidos).map((c) => c.proyecto))], minecraft);
  return { total: mods.length, lista, sinDatos: mods.filter((m) => !conocidos[m.sha1]).map((m) => m.titulo || m.archivo) };
}

export async function descargarMods(id, res) {
  const tipo = conMods(id);
  const { servidores } = await verEstado();
  const { config } = servidores.find((s) => s.id === id);
  const version = config ? `Minecraft ${config.minecraft}${config.forge ? ` con Forge ${config.forge}` : ''}` : 'la versión del servidor';
  const leeme = tipo === 'forge'
    ? `Mods del servidor.\n\n1. Instalá ${version}.\n2. Apretá Windows+R, escribí %appdata%\\.minecraft y copiá ahí la carpeta mods. Si ya había mods, sacalos antes.\n3. Abrí Minecraft con el perfil de Forge.\n`
    : `Mods del servidor crossplay (${version}).\n\nLos jugadores no necesitan instalarlos: van solo en el servidor.\n`;
  // Con Forge, si el modpack trae JEI los jugadores también lo necesitan.
  const sin = ['fabric-api', 'geyser-fabric', 'floodgate', 'skinrestorer', ...(tipo === 'fabric' ? ['jei', 'mezz_config', 'melius-commands', 'invview'] : [])];
  const subida = crypto.randomUUID();
  try {
    const { ruta, tamano } = await vm('mods_empaquetar', { id, subida, leeme, sin }, { timeout: 180000 });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Length', tamano);
    res.setHeader('Content-Disposition', `attachment; filename="mods-${id}${config ? `-${config.minecraft}` : ''}.zip"`);
    await bajar(ruta, res);
  } finally {
    await descartar(subida).catch(() => {});
  }
}

export function activarMods(id, archivos, activo) {
  conMods(id);
  return exclusiva(id, 'Cambiando mods', () => vm('mods_activar', { id, archivos: listaArchivos(archivos), activo: Boolean(activo) }));
}

export function borrarMods(id, archivos) {
  conMods(id);
  return exclusiva(id, 'Borrando mods', () => vm('mods_borrar', { id, archivos: listaArchivos(archivos) }));
}

export async function agregarMods(id, subida) {
  const tipo = conMods(id);
  return exclusiva(id, 'Agregando mods', async () => {
    const r = await vm('mods_agregar', { id, tipo, subida: validarSubida(subida) }, { timeout: 120000 });
    return { ...r, incompatibles: await sacarIncompatibles(id) };
  });
}

export function analizarPack(id, subida) {
  const tipo = conMods(id);
  return vm('pack_analizar', { tipo, subida: validarSubida(subida) }, { timeout: 180000 });
}

export async function aplicarPack(id, { subida, reemplazar, version }) {
  const tipo = conMods(id);
  validarSubida(subida);
  // La versión se valida antes de tocar nada.
  const inicial = version && (await verEstado()).servidores.find((s) => s.id === id);
  const config = version ? await armarConfig(id, version, inicial.config) : null;
  if (config) {
    const actual = (await leerDeNuevo()).servidores.find((s) => s.id === id);
    validarCambio(actual, config, version);
  }
  return conEstado(id, 'Instalando el modpack', async (avisar) => {
    const r = await vm('pack_aplicar', { id, tipo, subida, reemplazar: Boolean(reemplazar) }, { timeout: HORA, avisar });
    if (config) await escribirConfig(id, config);
    return { ...r, incompatibles: await sacarIncompatibles(id) };
  });
}

export function verJugadores(id) {
  buscar(id);
  return vm('jugadores', { id });
}

const LIMPIEZAS = ['mundo', 'jugadores', 'nether', 'end', 'config', 'instalacion', 'todo'];

export function limpiar(id, { que, jugador, semilla, listas }) {
  if (!LIMPIEZAS.includes(que)) throw new AppError('Elegí qué reiniciar.');
  return conEstado(id, 'Reiniciando los datos', async (avisar) => {
    const { servidores } = await verEstado();
    const { config } = servidores.find((s) => s.id === id);
    const opciones = que === 'mundo' && config && validarOpciones({ ...config.opciones, semilla });
    await vm('limpiar', { id, que, jugador, listas: Boolean(listas) }, { timeout: HORA, avisar });
    if (opciones) await escribirConfig(id, { ...config, opciones });
  });
}

export function verBackups(id) {
  buscar(id);
  return vm('backups', { id });
}

export function crearBackup(id, { tipo, nombre }) {
  if (!['mundo', 'completo'].includes(tipo)) throw new AppError('Elegí qué guardar.');
  return conEstado(id, 'Haciendo el backup', (avisar) =>
    vm('backup_crear', { id, tipo, nombre: String(nombre || '').slice(0, 40) }, { timeout: HORA, avisar }));
}

export function restaurarBackup(id, archivo) {
  return conEstado(id, 'Restaurando el backup', async (avisar) => {
    const { config } = await vm('backup_restaurar', { id, archivo: String(archivo) }, { timeout: HORA, avisar });
    if (config) await escribirConfig(id, config);
  });
}

export function borrarBackup(id, archivo) {
  buscar(id);
  return exclusiva(id, 'Borrando un backup', () => vm('backup_borrar', { id, archivo }));
}

export async function descargarBackup(id, archivo, res) {
  buscar(id);
  const { ruta, tamano } = await vm('backup_ruta', { id, archivo });
  res.setHeader('Content-Type', 'application/gzip');
  res.setHeader('Content-Length', tamano);
  res.setHeader('Content-Disposition', `attachment; filename="${id}_${archivo.replace(/[^\w.-]/g, '_')}"`);
  await bajar(ruta, res);
}

export function importarMundo(id, subida) {
  validarSubida(subida);
  return conEstado(id, 'Cambiando el mundo', (avisar) => vm('mundo_importar', { id, subida }, { timeout: HORA, avisar }));
}
