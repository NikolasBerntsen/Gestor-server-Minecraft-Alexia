import { pedir } from './api.js';
import { boton, h, preguntar } from './dom.js';

const casilla = (m, elegidos, detalle) => h('label', { className: 'tilde' },
  h('input', {
    type: 'checkbox', checked: elegidos.has(m.id),
    onchange: (e) => (e.target.checked ? elegidos.add(m.id) : elegidos.delete(m.id)),
  }),
  h('span', {}, h('strong', {}, m.titulo), detalle && h('span', { className: 'suave chico bloque' }, detalle)));

/** Busca en Modrinth mods que alcanza con tener en el servidor. Devuelve los elegidos. */
export async function elegirCompatibles(id) {
  const elegidos = new Set();
  const lista = h('div', { className: 'opciones' });
  const texto = h('input', { type: 'search', placeholder: 'Nombre o tema, en inglés: dungeons, trees', 'aria-label': 'Buscar en Modrinth' });
  let vuelta = 0;
  async function buscar() {
    const esta = ++vuelta;
    lista.replaceChildren(h('p', { className: 'suave' }, 'Buscando'));
    try {
      const r = await pedir(`/servidores/${id}/compatibles?${new URLSearchParams({ texto: texto.value })}`);
      if (esta !== vuelta) return;
      lista.replaceChildren(...(r.length ? r.map((m) => casilla(m, elegidos, m.detalle)) : [h('p', { className: 'suave' }, 'No hay mods compatibles con ese nombre.')]));
    } catch (err) {
      if (esta === vuelta) lista.replaceChildren(h('p', { className: 'nota' }, err.message));
    }
  }
  texto.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    buscar();
  });
  buscar();
  const si = await preguntar({
    titulo: 'Mods compatibles con Java y Bedrock',
    cuerpo: [
      h('p', { className: 'suave chico' }, 'Van solo en el servidor: ningún jugador tiene que instalar nada. Lo que un mod necesite se agrega solo.'),
      h('div', { className: 'linea' }, texto, boton('Buscar', buscar)), lista],
    botones: [{ texto: 'Instalar los elegidos', valor: true }],
  });
  return si ? [...elegidos] : [];
}

/** Muestra cuáles de los mods del modo Solo Java existen para crossplay. */
export async function elegirDesdeJava(id) {
  const { total, lista, sinDatos } = await pedir(`/servidores/${id}/compatibles/java`);
  const sirven = lista.filter((m) => m.sirve);
  const no = [...lista.filter((m) => !m.sirve).map((m) => m.titulo), ...sinDatos];
  const elegidos = new Set(sirven.map((m) => m.id));
  const si = await preguntar({
    titulo: 'Mods de Solo Java que sirven acá',
    cuerpo: [
      !total && h('p', {}, 'El modo Solo Java todavía no tiene mods cargados.'),
      total > 0 && !sirven.length && h('p', {}, 'Ninguno de sus mods tiene una versión que funcione con Bedrock.'),
      h('div', { className: 'opciones' }, sirven.map((m) => casilla(m, elegidos))),
      no.length > 0 && h('details', {}, h('summary', {}, `${no.length} no se pueden usar o no están en Modrinth`), h('p', { className: 'suave chico' }, no.join(', '))),
    ],
    botones: sirven.length ? [{ texto: 'Instalar los elegidos', valor: true }] : [], cancelar: sirven.length ? 'Cancelar' : 'Cerrar',
  });
  return si ? [...elegidos] : [];
}
