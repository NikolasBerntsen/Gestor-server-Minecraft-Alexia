import { pedir } from './api.js';
import { avisar, boton, h, preguntar } from './dom.js';

const fecha = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short' });
const casilla = (control, texto) => h('label', { className: 'tilde' }, control, h('span', {}, texto));

export function vistaAvanzado(s, { correr, prendido, refrescar }) {
  const jugadores = h('div', { className: 'rolada' }, h('p', { className: 'vacio' }, 'Buscando jugadores'));

  async function hacer({ titulo, detalle, texto, datos, listo, campos = [], leer = () => ({}) }) {
    if (prendido()) {
      avisar('Apagá el servidor antes de hacer esto.', true);
      return;
    }
    const si = await preguntar({
      titulo, cuerpo: [h('p', {}, detalle), ...campos,
        datos.que !== 'instalacion' && h('p', { className: 'suave chico' }, 'Antes se guarda un backup. Para deshacer, restauralo desde Mundo y backups.')],
      botones: [{ texto, valor: true, clase: 'peligro' }],
    });
    if (!si) return;
    try {
      await correr(`/servidores/${s.id}/limpiar`, { ...datos, ...leer() }, listo);
      refrescar();
    } catch (err) {
      avisar(err.message, true);
    }
  }

  const accion = (nombre, explicacion, texto, alApretar) => h('div', { className: 'accion' },
    h('div', {}, h('strong', {}, nombre), h('p', { className: 'suave chico' }, explicacion)), boton(texto, alApretar, 'peligro'));

  function mundoNuevo() {
    const semilla = h('input', { type: 'text', maxLength: 60, placeholder: 'Vacía: al azar' });
    const listas = h('input', { type: 'checkbox' });
    return hacer({
      titulo: '¿Empezar un mundo nuevo?', texto: 'Borrar y empezar de nuevo', datos: { que: 'mundo' }, listo: 'Listo: el mundo nuevo se crea al prender.',
      detalle: 'Se borran las construcciones y también el inventario, la experiencia y los logros de todos. Los mods y los ajustes quedan.',
      campos: [h('label', { className: 'campo' }, h('span', {}, 'Semilla'), semilla),
        casilla(listas, 'Borrar también operadores, permitidos y expulsados')],
      leer: () => ({ semilla: semilla.value, listas: listas.checked }),
    });
  }

  const dimension = (que, nombre, extra = '') => hacer({
    titulo: `¿Generar de nuevo ${nombre}?`, texto: 'Generar de nuevo', datos: { que }, listo: 'Listo: se genera de nuevo al entrar.',
    detalle: `Se pierde todo lo construido ahí. Que salgan antes los que estén adentro, porque pueden aparecer dentro de una pared.${extra}`,
  });

  let mostrados = null;
  async function cargarJugadores() {
    try {
      const lista = await pedir(`/servidores/${s.id}/jugadores`);
      // Sin cambios no se redibuja, para no perder el foco ni la posición.
      if (JSON.stringify(lista) === mostrados) return;
      mostrados = JSON.stringify(lista);
      jugadores.replaceChildren(lista.length ? h('table', { className: 'tabla' },
        h('tbody', {}, lista.map((j) => h('tr', {},
          h('td', {}, h('div', { className: 'nombre' }, j.nombre || j.id), h('div', { className: 'suave chico' }, j.conectado ? 'Jugando ahora' : `Última vez: ${fecha.format(j.visto)}`)),
          h('td', {}, boton('Reiniciar', () => hacer({
            titulo: `¿Reiniciar a ${j.nombre || 'este jugador'}?`, texto: 'Reiniciar jugador', datos: { que: 'jugadores', jugador: j.id }, listo: 'Jugador reiniciado.',
            detalle: 'Pierde el inventario, el cofre de Ender, la experiencia, los logros y las estadísticas. El mundo no cambia.',
          }), 'menor'))))))
        : h('p', { className: 'vacio' }, 'Todavía no entró nadie a este mundo.'));
    } catch (err) {
      mostrados = null;
      jugadores.replaceChildren(h('p', { className: 'vacio' }, err.message));
    }
  }

  cargarJugadores();
  const reloj = setInterval(() => !document.hidden && cargarJugadores(), 15000);
  return {
    cerrar: () => clearInterval(reloj),
    el: [
      h('p', { className: 'suave' }, 'Se usan con el servidor apagado. Antes de borrar datos se guarda un backup.'),
      h('section', { className: 'bloques' }, h('h2', {}, 'Mundo'),
        accion('Empezar todo de cero', 'Mundo nuevo y jugadores nuevos. Quedan los mods y los ajustes.', 'Mundo nuevo', mundoNuevo),
        accion('Nether', 'Vuelve a generarse. El resto del mundo y los inventarios quedan.', 'Regenerar Nether', () => dimension('nether', 'el Nether')),
        accion('End', 'Vuelve a generarse, con sus ciudades y sus élitros.', 'Regenerar End',
          () => dimension('end', 'el End', ' En versiones anteriores a la 26.1, el dragón ya derrotado no vuelve solo.'))),
      h('section', { className: 'bloques' }, h('h2', {}, 'Jugadores'),
        accion('Reiniciar a todos', 'Inventario, cofre de Ender, experiencia, logros y estadísticas. El mundo y los cofres comunes quedan.', 'Reiniciar jugadores', () => hacer({
          titulo: '¿Reiniciar a todos los jugadores?', texto: 'Reiniciar a todos', datos: { que: 'jugadores' }, listo: 'Jugadores reiniciados.',
          detalle: 'Todos vuelven al punto de inicio sin nada. El mundo no cambia.',
        })),
        jugadores),
      h('section', { className: 'bloques' }, h('h2', {}, 'Servidor'),
        s.grupo === 'mods' && accion('Configuración de los mods', 'La borra para que cada mod la cree de nuevo. Sirve si un mod quedó mal configurado.', 'Restablecer', () => hacer({
          titulo: '¿Restablecer la configuración de los mods?', texto: 'Restablecer', datos: { que: 'config' }, listo: 'Configuración restablecida.',
          detalle: 'También se pierde la configuración que haya traído el modpack.',
        })),
        accion('Reinstalar', 'Descarga otra vez Minecraft y su cargador. No toca el mundo ni los mods.', 'Reinstalar', () => hacer({
          titulo: '¿Reinstalar Minecraft?', texto: 'Reinstalar', datos: { que: 'instalacion' }, listo: 'Se reinstala la próxima vez que lo prendas.',
          detalle: 'Sirve si el servidor no arranca por un archivo dañado. El próximo arranque tarda más.',
        })),
        accion('Borrar este servidor', 'Mundo, jugadores, mods y versión. Los backups quedan.', 'Borrar todo', () => hacer({
          titulo: `¿Borrar todo ${s.nombre}?`, texto: 'Borrar todo', datos: { que: 'todo' }, listo: 'Servidor borrado. Los backups quedaron guardados.',
          detalle: 'Queda sin configurar, como la primera vez.',
        }))),
    ].filter(Boolean),
  };
}
