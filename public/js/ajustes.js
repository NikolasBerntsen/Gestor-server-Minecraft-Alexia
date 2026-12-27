import { pedir } from './api.js';
import { avisar, h, preguntar } from './dom.js';
import { editorPresentacion } from './presentacion.js';

const opcion = (valor, texto, elegido) => h('option', { value: valor, selected: valor === elegido }, texto);
const campo = (nombre, control, ayuda) =>
  h('label', { className: 'campo' }, h('span', {}, nombre), control, ayuda && h('span', { className: 'suave chico' }, ayuda));
const tilde = (control, nombre, ayuda) =>
  h('label', { className: 'tilde' }, control, h('span', {}, nombre, ayuda && h('span', { className: 'suave chico' }, ` ${ayuda}`)));

export function vistaAjustes(s, { correr, refrescar }) {
  const o = s.opciones;
  const c = s.config;
  const forge = s.tipo === 'forge';
  const tipo = s.crossplay ? 'fabric' : s.tipo;
  const guardar = h('button', { className: 'boton principal', disabled: true }, c ? 'Guardar ajustes' : 'Guardar y dejar listo');
  const version = h('select', { disabled: true }, h('option', {}, 'Buscando versiones'));
  const build = h('select', { disabled: true }, h('option', {}, 'Elegí primero la versión'));
  const numero = (valor, min, max) => h('input', { type: 'number', value: valor, min, max, required: true });
  const marca = (valor) => h('input', { type: 'checkbox', checked: valor });
  const e = {
    memoria: numero(c?.memoria ?? s.memoria, 1, 10),
    dificultad: h('select', {}, [['peaceful', 'Pacífico'], ['easy', 'Fácil'], ['normal', 'Normal'], ['hard', 'Difícil']].map(([v, t]) => opcion(v, t, o.dificultad))),
    modo: h('select', {}, [['survival', 'Supervivencia'], ['creative', 'Creativo'], ['adventure', 'Aventura']].map(([v, t]) => opcion(v, t, o.modo))),
    vision: numero(o.vision, 3, 32),
    semilla: h('input', { type: 'text', value: o.semilla, maxLength: 60 }),
    pvp: marca(o.pvp),
    soloLista: marca(o.soloLista),
    cuentasOriginales: marca(o.cuentasOriginales),
    consolas: marca(c?.consolas),
    skins: marca(c?.skins ?? true),
  };
  const presentacion = editorPresentacion(s);
  const skins = tilde(e.skins, 'Mostrar las skins de las cuentas premium.', 'Sin "Exigir cuenta original", Minecraft no las busca: lo hace un mod en el servidor, por el nombre del jugador. Cada uno puede cambiarla con /skin set mojang Nombre.');
  const verSkins = () => { skins.hidden = !s.crossplay || e.cuentasOriginales.checked; };
  e.cuentasOriginales.addEventListener('change', verSkins);
  verSkins();
  let orden = [];
  const vieja = h('p', { className: 'nota', hidden: true }, 'Bedrock ya pide una versión más nueva. Si ese jugador no puede entrar, elegí la última y guardá: antes se hace un backup completo.');

  async function cargarForge(elegido) {
    guardar.disabled = true;
    build.disabled = true;
    const pedida = version.value;
    const f = await pedir(`/versiones/forge/${pedida}`);
    if (version.value !== pedida) return;
    const sugerido = elegido ?? f.recomendada ?? f.ultima ?? f.todas[0];
    build.replaceChildren(...f.todas.map((b) => opcion(b, `${b}${b === f.recomendada ? ' (recomendada)' : b === f.ultima ? ' (última)' : ''}`, sugerido)));
    build.disabled = false;
    guardar.disabled = false;
  }

  async function cargarVersiones() {
    try {
      const lista = await pedir(`/versiones/${tipo}`);
      const atrasada = c && !lista.some((v) => v.id === c.minecraft);
      if (atrasada) lista.push({ id: c.minecraft });
      vieja.hidden = !(atrasada && s.crossplay);
      orden = lista.map((v) => v.id);
      const inicial = c?.minecraft ?? (forge ? '1.20.1' : orden[0]);
      version.replaceChildren(...lista.map((v, i) => opcion(v.id, `${v.id}${i === 0 ? ' (última)' : ''}${forge && !v.recomendada ? ' (Forge en prueba)' : ''}`, inicial)));
      version.disabled = false;
      if (forge) await cargarForge(c?.forge);
      else guardar.disabled = false;
    } catch (err) {
      avisar(err.message, true);
    }
  }
  version.addEventListener('change', () => forge && cargarForge().catch((err) => avisar(err.message, true)));

  async function enviarForm(ev) {
    ev.preventDefault();
    const datos = {
      minecraft: version.value,
      ...(forge && { forge: build.value }),
      crossplay: s.crossplay,
      consolas: s.crossplay && e.consolas.checked,
      skins: s.crossplay && e.skins.checked,
      memoria: Number(e.memoria.value),
      opciones: {
        ...presentacion.leer(), dificultad: e.dificultad.value, modo: e.modo.value,
        vision: Number(e.vision.value), semilla: e.semilla.value,
        pvp: e.pvp.checked, soloLista: e.soloLista.checked, cuentasOriginales: e.cuentasOriginales.checked,
      },
    };
    const cambia = c && (c.minecraft !== datos.minecraft || (forge && c.forge !== datos.forge));
    if (cambia && s.hay_mundo) {
      const baja = orden.indexOf(datos.minecraft) > orden.indexOf(c.minecraft);
      const si = await preguntar({
        titulo: `¿Pasar a Minecraft ${datos.minecraft}?`,
        cuerpo: [
          h('p', {}, 'Ya hay un mundo creado. Antes de cambiar se hace un backup completo.'),
          baja && h('p', { className: 'nota' }, `Es más vieja que la actual (${c.minecraft}): Minecraft no puede abrir este mundo ahí y se puede romper.`),
        ],
        botones: [{ texto: baja ? 'Cambiar igual' : 'Cambiar versión', valor: true, clase: baja ? 'peligro' : 'principal' }],
      });
      if (!si) return;
      datos.aceptoBajar = baja;
    }
    guardar.disabled = true;
    try {
      const r = await correr(`/servidores/${s.id}/config`, datos, null, 'PUT');
      await presentacion.guardarFoto();
      avisar('Ajustes guardados.');
      if (r?.faltaSkins) avisar(`El mod de skins todavía no salió para Minecraft ${datos.minecraft}. Cuando salga, volvé a guardar los ajustes.`, true);
      if (r?.reiniciar) avisar('Los cambios se aplican cuando reinicies el servidor.');
      refrescar();
    } catch (err) {
      avisar(err.message, true);
      guardar.disabled = false;
    }
  }

  cargarVersiones();
  return {
    el: [h('form', { className: 'vista', onsubmit: enviarForm },
      h('fieldset', {}, h('legend', {}, 'Versión'),
        vieja,
        h('div', { className: 'campos' },
          campo('Minecraft', version, s.crossplay ? 'Con Bedrock hay que usar la última: su app se actualiza sola.' : 'Se descarga sola la próxima vez que prendas el servidor.'),
          forge && campo('Forge', build, 'Los jugadores necesitan la misma versión de Minecraft y los mismos mods.'),
          campo('Memoria (GB)', e.memoria, 'La VM tiene unos 11 GB y el sistema necesita lugar: con más de 8 se puede quedar sin memoria.'))),
      presentacion.el,
      h('fieldset', {}, h('legend', {}, 'Partida'),
        h('div', { className: 'campos' },
          campo('Dificultad', e.dificultad),
          campo('Modo de juego', e.modo),
          campo('Distancia de visión', e.vision, 'En chunks. Más alta, más trabajo para la VM.'),
          campo('Semilla', e.semilla, 'Solo cuenta al crear un mundo nuevo.')),
        s.crossplay && tilde(e.consolas, 'Mostrar el servidor a las consolas como partida de un amigo.', 'Opcional: necesita una cuenta de Microsoft aparte. Con una app de LAN en el celular no hace falta.'),
        tilde(e.pvp, 'Los jugadores se pueden pegar entre sí (PvP)'),
        tilde(e.soloLista, 'Entran solo los jugadores permitidos.', s.crossplay ? 'Desde la consola: whitelist add nombre (Java) o fwhitelist add nombre (Bedrock)' : 'Se agregan desde la consola: whitelist add nombre'),
        tilde(e.cuentasOriginales, 'Exigir cuenta original de Minecraft.', s.crossplay ? 'Los de Bedrock entran con su cuenta de Microsoft, sin comprar Java.' : 'Sin esto, cualquiera puede entrar con el nombre de otro.'),
        skins),
      h('div', {}, guardar))],
  };
}
