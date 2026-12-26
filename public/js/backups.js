import { pedir, subir } from './api.js';
import { avisar, boton, h, preguntar, tamano, zona } from './dom.js';

const fecha = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short' });

export function vistaBackups(s, { correr, prendido }) {
  const lista = h('div', { className: 'rolada' }, h('p', { className: 'vacio' }, 'Buscando backups'));
  const estado = h('p', { className: 'suave', role: 'status' });
  const base = `/servidores/${s.id}/backups`;
  const de = (b) => `${base}/${encodeURIComponent(b.archivo)}`;

  async function cargar() {
    try {
      pintar(await pedir(base));
    } catch (err) {
      lista.replaceChildren(h('p', { className: 'vacio' }, err.message));
    }
  }

  async function crear(tipo) {
    const nombre = h('input', { type: 'text', maxLength: 40, placeholder: 'Opcional' });
    const si = await preguntar({
      titulo: tipo === 'mundo' ? 'Backup del mundo' : 'Backup completo',
      cuerpo: [
        h('p', {}, tipo === 'mundo' ? 'Guarda el mundo, los operadores y la lista de permitidos.' : 'Guarda el mundo, los mods, la configuración y la versión.'),
        h('label', { className: 'campo' }, h('span', {}, 'Nombre'), nombre),
      ],
      botones: [{ texto: 'Hacer backup', valor: true }],
    });
    if (si) await correr(base, { tipo, nombre: nombre.value }, 'Backup guardado.').catch((e) => avisar(e.message, true));
    cargar();
  }

  async function restaurar(b) {
    if (prendido()) {
      avisar('Apagá el servidor antes de restaurar.', true);
      return;
    }
    const si = await preguntar({
      titulo: '¿Restaurar este backup?',
      cuerpo: [h('p', {}, `El servidor vuelve a como estaba el ${fecha.format(b.fecha)}. Antes se guarda un backup de cómo está ahora.`)],
      botones: [{ texto: 'Restaurar', valor: true }],
    });
    if (si) await correr(`${de(b)}/restaurar`, {}, 'Backup restaurado.').catch((e) => avisar(e.message, true));
    cargar();
  }

  async function borrar(b) {
    const si = await preguntar({
      titulo: '¿Eliminar este backup?',
      cuerpo: [h('p', {}, `${b.nombre || 'Sin nombre'}, del ${fecha.format(b.fecha)}. No se puede recuperar.`)],
      botones: [{ texto: 'Eliminar', valor: true, clase: 'peligro' }],
    });
    if (si) await pedir(de(b), { metodo: 'DELETE' }).catch((e) => avisar(e.message, true));
    cargar();
  }

  function pintar(backups) {
    if (!backups.length) {
      lista.replaceChildren(h('p', { className: 'vacio' }, 'Todavía no hay backups de este servidor.'));
      return;
    }
    lista.replaceChildren(h('table', { className: 'tabla' },
      h('thead', {}, h('tr', {}, ['Fecha', 'Contenido', 'Tamaño', ''].map((t, i) => h('th', { className: i === 2 ? 'ocultable' : '' }, t)))),
      h('tbody', {}, backups.map((b) => h('tr', {},
        h('td', {}, h('div', { className: 'nombre' }, fecha.format(b.fecha)), h('div', { className: 'suave chico' }, b.nombre)),
        h('td', {}, b.tipo === 'completo' ? 'Completo' : 'Mundo', h('div', { className: 'suave chico' }, b.version && `Minecraft ${b.version}`)),
        h('td', { className: 'ocultable num' }, tamano(b.tamano)),
        h('td', {},
          boton('Restaurar', () => restaurar(b), 'menor'), ' ',
          h('a', { className: 'boton fantasma menor', href: `/api${de(b)}`, download: '' }, 'Descargar'),
          boton('Eliminar', () => borrar(b), 'fantasma malo menor')))))));
  }

  async function importar([archivo]) {
    try {
      if (prendido()) throw new Error('Apagá el servidor antes de cambiar el mundo.');
      if (!/\.zip$/i.test(archivo.name)) throw new Error('El mundo tiene que venir en un .zip.');
      const si = await preguntar({
        titulo: '¿Usar este mundo en el servidor?',
        cuerpo: [h('p', {}, `${archivo.name} reemplaza al mundo actual. Si ya hay uno, antes se guarda en un backup.`)],
        botones: [{ texto: 'Usar este mundo', valor: true }],
      });
      if (!si) return;
      const subida = await subir([archivo], (p) => { estado.textContent = `Subiendo ${p}%`; });
      estado.textContent = '';
      await correr(`/servidores/${s.id}/mundo`, { subida }, 'Mundo cambiado.');
    } catch (err) {
      estado.textContent = '';
      avisar(err.message, true);
    }
    cargar();
  }

  cargar();
  return {
    el: [
      h('div', { className: 'cabecera' },
        h('div', { className: 'suave' }, 'Se pueden hacer con el servidor prendido. Quedan en la VM: descargá a tu PC los que te importen.'),
        boton('Backup del mundo', () => crear('mundo'), 'principal'),
        boton('Backup completo', () => crear('completo'))),
      lista,
      zona({ texto: 'Traer un mundo de tu PC', detalle: 'Un .zip con la carpeta del mundo (la que tiene level.dat).', acepta: '.zip', alElegir: importar }),
      estado,
    ],
  };
}
