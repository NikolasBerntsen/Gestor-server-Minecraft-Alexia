import { abrirConfiguracion, vigilarActualizaciones } from './actualizacion.js';
import { vistaAjustes } from './ajustes.js';
import { enviar, pedir, seguirTarea } from './api.js';
import { vistaAvanzado } from './avanzado.js';
import { vistaBackups } from './backups.js';
import { vistaComandos } from './comandos.js';
import { vistaReglas } from './reglas.js';
import { copiable, copiar, mensajeDiscord, mostrarConexion, selectorModo } from './conexion.js';
import { vistaConsola } from './consola.js';
import { avisar, boton, h, preguntar, tamano } from './dom.js';
import { mostrarInstalacion } from './instalacion.js';
import { vistaMods } from './mods.js';

const $ = (id) => document.getElementById(id);
const ESTADOS = { prendido: 'Prendido', arrancando: 'Arrancando', apagado: 'Apagado', fallando: 'No arranca' };
const VISTAS = { consola: vistaConsola, mods: vistaMods, backups: vistaBackups, ajustes: vistaAjustes, reglas: vistaReglas, comandos: vistaComandos, avanzado: vistaAvanzado };

let datos = null;
let lectura = 0;
let ultimaMostrada = 0;
let elegido = null;
let pestana = 'consola';
let abierta = null;
let dibujado = '';
const tareas = new Map();
// Modo elegido en pantalla: qué servidor se ve en cada tarjeta y si Vanilla se va a crear con crossplay.
let modoMods = localStorage.getItem('modoMods') === 'crossplay' ? 'crossplay' : 'modeado';
let vanillaNuevo = false;

const servidor = (id = elegido) => datos.servidores.find((s) => s.id === id);

async function refrescar() {
  const turno = ++lectura;
  try {
    const nuevos = await pedir('/estado');
    if (turno < ultimaMostrada) return;
    ultimaMostrada = turno;
    datos = nuevos;
    const vanilla = servidor('vanilla');
    if (!vanilla.config) vanilla.crossplay = vanillaNuevo;
    $('corte').hidden = true;
    for (const s of datos.servidores) if (s.tarea && !tareas.has(s.id)) seguir(s.id, s.tarea).catch((e) => avisar(e.message, true));
    const { vm } = datos;
    $('vm').textContent = `${vm.host}    RAM ${tamano(vm.ram_total - vm.ram_libre)} de ${tamano(vm.ram_total)}    Disco libre ${tamano(vm.disco_libre)}`;
    pintar();
  } catch (err) {
    if (turno < ultimaMostrada) return;
    ultimaMostrada = turno;
    $('corte').textContent = err.message;
    $('corte').hidden = false;
  }
}

/** Sigue una tarea del servidor mostrando el avance en su tarjeta. */
async function seguir(id, tarea) {
  tareas.set(id, { mensaje: 'Empezando', pct: null });
  pintar();
  try {
    return await seguirTarea(tarea, (t) => {
      tareas.set(id, t);
      pintar();
    });
  } finally {
    tareas.delete(id);
    await refrescar();
  }
}

async function correrEn(id, ruta, cuerpo, listo, metodo = 'POST') {
  const { tarea } = await pedir(ruta, { metodo, datos: cuerpo });
  const r = await seguir(id, tarea);
  if (listo) avisar(listo);
  return r;
}

async function accion(id, cual) {
  try {
    let cuerpo = {};
    const otros = datos.servidores.filter((s) => s.id !== id && s.estado !== 'apagado');
    if (cual === 'prender' && otros.length) {
      const nombres = otros.map((s) => s.nombre).join(' y ');
      const jugando = otros.reduce((n, s) => n + (s.jugadores?.conectados ?? 0), 0);
      const si = await preguntar({
        titulo: `${nombres} está prendido`,
        cuerpo: [
          h('p', {}, 'Comparten la dirección, así que hay uno solo prendido a la vez. Su mundo se guarda antes de apagarlo.'),
          jugando > 0 && h('p', { className: 'nota' }, `Hay gente jugando ahí (${jugando}): se va a desconectar.`)],
        botones: [{ texto: `Apagar ${nombres} y prender este`, valor: true }],
      });
      if (!si) return;
      cuerpo = { apagarOtros: true };
    }
    const jugando = servidor(id).jugadores?.conectados;
    if (cual !== 'prender' && jugando) {
      const si = await preguntar({
        titulo: jugando === 1 ? 'Hay 1 jugador conectado' : `Hay ${jugando} jugadores conectados`,
        cuerpo: [h('p', {}, 'Se van a desconectar. El mundo se guarda.')],
        botones: [{ texto: cual === 'apagar' ? 'Apagar igual' : 'Reiniciar igual', valor: true, clase: 'peligro' }],
      });
      if (!si) return;
    }
    await correrEn(id, `/servidores/${id}/${cual}`, cuerpo);
  } catch (err) {
    avisar(err.message, true);
  }
}

async function cambiarModo(s, crossplay) {
  if (s.grupo === 'mods') {
    modoMods = crossplay ? 'crossplay' : 'modeado';
    localStorage.setItem('modoMods', modoMods);
    elegir(modoMods);
    return;
  }
  if (!s.config) {
    vanillaNuevo = crossplay;
    s.crossplay = crossplay;
    elegir(s.id, 'ajustes');
    return;
  }
  try {
    if (s.estado !== 'apagado') throw new Error('Apagá el servidor antes de cambiar quiénes pueden entrar.');
    const { minecraft, memoria, opciones, consolas } = s.config;
    const aceptadas = crossplay ? (await pedir('/versiones/fabric')).map((v) => v.id) : [minecraft];
    const nueva = aceptadas.includes(minecraft) ? minecraft : aceptadas[0];
    if (nueva !== minecraft) {
      const si = await preguntar({
        titulo: `¿Pasar a Minecraft ${nueva}?`,
        cuerpo: [h('p', {}, `Bedrock solo puede entrar a la ${nueva} y el servidor está en la ${minecraft}. El mundo se conserva, con un backup completo antes.`)],
        botones: [{ texto: 'Cambiar versión', valor: true }],
      });
      if (!si) return;
    }
    await correrEn(s.id, `/servidores/${s.id}/config`, { minecraft: nueva, memoria, opciones, crossplay, consolas },
      crossplay ? 'Listo: van a poder entrar Java y Bedrock.' : 'Listo: va a entrar solo Java.', 'PUT');
    elegir(s.id);
  } catch (err) {
    avisar(err.message, true);
  }
}

// Floodgate les pone un punto adelante del nombre a los que entran desde Bedrock.
const contador = ({ conectados, nombres }) => h('div', { className: 'contador' },
  h('strong', {}, String(conectados)),
  h('div', {}, h('span', {}, conectados === 1 ? 'jugador conectado' : 'jugadores conectados'),
    nombres.length > 0 && h('ul', { 'aria-label': 'Jugadores conectados' }, nombres.map((n) =>
      h('li', {}, n.replace(/^\./, ''), n.startsWith('.') && h('span', { className: 'suave' }, ' Bedrock'))))));

function avisoConsolas({ estado, codigo, nombre }) {
  if (estado === 'lista') return h('p', { className: 'chico suave' }, `Consolas: agregar como amigo a ${nombre ?? 'la cuenta vinculada'}.`);
  if (estado !== 'codigo') return h('p', { className: 'chico suave' }, 'Consolas: conectando con Xbox.');
  return h('div', { className: 'nota vinculo' },
    h('p', {}, 'Para que entren las consolas, abrí ', h('a', { href: 'https://www.microsoft.com/link', target: '_blank', rel: 'noopener' }, 'microsoft.com/link'),
      ', entrá con la cuenta aparte y poné este código: ', h('strong', {}, codigo)));
}

function tarjeta(s) {
  const t = tareas.get(s.id);
  const activo = s.estado !== 'apagado';
  const j = s.jugadores;
  return h('article', { className: `servidor ${s.estado}${s.id === elegido ? ' elegido' : ''}` },
    h('div', { className: 'arriba' },
      h('button', { className: 'elegir', 'aria-pressed': String(s.id === elegido), onclick: () => elegir(s.id) }, s.grupo === 'mods' ? 'Con mods' : s.nombre),
      h('span', { className: 'estado' }, s.config ? ESTADOS[s.estado] : 'Sin configurar')),
    selectorModo(s.crossplay, (valor) => cambiarModo(s, valor), { disabled: Boolean(t) }),
    h('dl', { className: 'datos' },
      h('dt', {}, 'Versión'),
      h('dd', {}, s.config ? `${s.config.minecraft}${s.config.forge ? `, Forge ${s.config.forge}` : ''}` : 'Elegila en Ajustes'),
      h('dt', {}, 'Java'), h('dd', {}, copiable(s.direccion, 'IP copiada.')),
      s.crossplay && [h('dt', {}, 'Bedrock'), h('dd', {}, copiable(s.direccion, 'IP copiada.'), ' puerto ', copiable(String(s.puertos.bedrock), 'Puerto copiado.'))],
      s.uso && activo && [h('dt', {}, 'Consumo'), h('dd', {}, `${s.uso.ram.replace('GiB', ' GB').replace('MiB', ' MB')} de RAM, ${s.uso.cpu} de CPU`)]),
    j && contador(j),
    s.estado === 'fallando' && (s.motivos?.length
      ? h('div', { className: 'nota' }, s.motivos.map((m) => h('p', {}, m)))
      : h('p', { className: 'chico' }, 'Mirá la consola: ahí aparece el motivo.')),
    s.consolas && avisoConsolas(s.consolas),
    t && h('div', { className: 'tarea' }, h('span', {}, t.mensaje),
      h('div', { className: `avance${t.pct === null ? ' sinfin' : ''}` }, barra(t.pct))),
    h('div', { className: 'acciones' },
      !s.config && boton('Elegir versión', () => elegir(s.id, 'ajustes'), 'principal'),
      s.config && !activo && boton('Prender', () => accion(s.id, 'prender'), 'principal', { disabled: Boolean(t) }),
      activo && boton('Apagar', () => accion(s.id, 'apagar'), 'peligro', { disabled: Boolean(t) }),
      activo && boton('Reiniciar', () => accion(s.id, 'reiniciar'), '', { disabled: Boolean(t) }),
      boton('Cómo conectarse', () => mostrarConexion(s)),
      boton('Copiar IP', () => copiar(s.direccion, 'IP copiada.')),
      boton('Copiar para Discord', () => copiar(mensajeDiscord(s), 'Mensaje copiado. Pegalo en Discord.'))));
}

function barra(pct) {
  const i = h('i');
  if (pct !== null) i.style.width = `${pct}%`;
  return i;
}

function pintar() {
  if (!datos) return;
  if (!elegido) {
    const activo = datos.servidores.find((s) => s.estado !== 'apagado');
    if (activo?.grupo === 'mods') modoMods = activo.id;
    elegido = (activo ?? datos.servidores[0]).id;
  }
  const visibles = datos.servidores.filter((s) => s.grupo !== 'mods' || s.id === modoMods);
  const firma = JSON.stringify([datos.servidores, [...tareas], elegido, modoMods]);
  if (firma !== dibujado) {
    dibujado = firma;
    const foco = [...$('servidores').querySelectorAll('button')].indexOf(document.activeElement);
    $('servidores').replaceChildren(...visibles.map(tarjeta));
    if (foco >= 0) $('servidores').querySelectorAll('button')[foco]?.focus();
  }
  if (!abierta) abrir();
}

function elegir(id, cual) {
  const s = servidor(id);
  elegido = id;
  if (cual) pestana = cual;
  if (pestana === 'mods' && s.grupo !== 'mods') pestana = 'consola';
  pintar();
  abrir();
}

function abrir() {
  abierta?.cerrar?.();
  const s = servidor();
  const lista = [['consola', 'Consola'], s.grupo === 'mods' && ['mods', 'Mods'], ['backups', 'Mundo y backups'], ['ajustes', 'Ajustes'], ['reglas', 'Reglas'], ['comandos', 'Comandos'], ['avanzado', 'Avanzado']].filter(Boolean);
  $('pestanas').replaceChildren(...lista.map(([id, texto]) => h('button', {
    type: 'button', role: 'tab', 'aria-selected': String(id === pestana), onclick: () => elegir(s.id, id),
  }, texto)));
  abierta = VISTAS[pestana](s, {
    actual: () => servidor(s.id),
    correr: (...args) => correrEn(s.id, ...args),
    prendido: () => servidor(s.id).estado !== 'apagado',
    refrescar: () => elegido === s.id && abrir(),
  });
  $('vista').replaceChildren(...abierta.el);
  $('panel').hidden = false;
}

// Un archivo soltado fuera de la zona no tiene que sacar al usuario del panel.
for (const evento of ['dragover', 'drop']) document.addEventListener(evento, (e) => e.preventDefault());

$('configuracion').addEventListener('click', abrirConfiguracion);
$('salir').addEventListener('click', async () => {
  try {
    await enviar('/salir');
    document.body.replaceChildren(h('main', {}, h('h2', {}, 'El gestor se cerró'), h('p', { className: 'suave' }, 'Los servidores siguen como estaban. Ya podés cerrar esta pestaña.')));
    clearInterval(reloj);
  } catch (err) {
    avisar(err.message, true);
  }
});

let reloj = null;
async function empezar() {
  vigilarActualizaciones();
  try {
    const conexion = await pedir('/conexion');
    if (conexion.falta || window.location.search === '?conexion') {
      mostrarInstalacion(conexion);
      return;
    }
  } catch (err) {
    avisar(err.message, true);
  }
  refrescar();
  reloj = setInterval(() => !document.hidden && refrescar(), 5000);
}
empezar();
