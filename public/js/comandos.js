import { pedir } from './api.js';
import { avisar, h } from './dom.js';

const NOMBRE = /^[.*]?\w{1,16}$/;

/** Activa los comandos (cheats) y define qué jugadores los pueden usar. */
export function vistaComandos(s, { prendido }) {
  const ruta = `/servidores/${s.id}/comandos`;
  let activo = false;
  let nombres = [];
  let conocidos = [];
  let pendientes = [];

  const interruptor = h('button', { type: 'button', className: 'boton', role: 'switch', disabled: true, onclick: () => guardar(!activo, nombres) }, 'Cargando');
  const estado = h('p', { role: 'status' });
  const aviso = h('input', { type: 'checkbox', checked: true });
  const lista = h('div', { className: 'permitidos' });
  const nuevo = h('input', { type: 'text', maxLength: 17, placeholder: 'Nombre del jugador', 'aria-label': 'Nombre del jugador', autocomplete: 'off', spellcheck: false });
  const igual = (a) => (b) => a.toLowerCase() === b.toLowerCase();

  function dibujar() {
    interruptor.disabled = false;
    interruptor.textContent = activo ? 'Desactivar comandos' : 'Activar comandos';
    interruptor.className = `boton ${activo ? 'peligro' : 'principal'}`;
    interruptor.setAttribute('aria-checked', String(activo));
    estado.textContent = activo ? `Activados para ${nombres.filter((n) => !pendientes.includes(n)).join(', ')}.` : 'Desactivados: nadie puede usar comandos en el juego.';
    const todos = [...nombres, ...conocidos.filter((n) => !nombres.some(igual(n)))];
    lista.replaceChildren(...(todos.length ? todos.map((n) => h('label', { className: 'tilde' },
      h('input', {
        type: 'checkbox', checked: nombres.includes(n),
        onchange: (e) => guardar(activo, e.target.checked ? [...nombres, n] : nombres.filter((x) => x !== n)),
      }),
      h('span', {}, n.replace(/^\./, ''), n.startsWith('.') && h('span', { className: 'suave' }, ' Bedrock'),
        pendientes.includes(n) && h('span', { className: 'suave chico' }, ' Falta que entre al servidor. Después, destildalo y volvé a tildarlo.'))))
      : [h('p', { className: 'suave' }, 'Todavía no entró nadie. Podés agregar a alguien por su nombre.')]));
  }

  async function guardar(encender, elegidos) {
    if (encender && !elegidos.length && !activo) {
      avisar('Elegí primero quién los puede usar.', true);
      return;
    }
    if ((encender || activo) && !prendido()) {
      avisar('Prendé el servidor para cambiar los comandos.', true);
      dibujar();
      return;
    }
    interruptor.disabled = true;
    lista.inert = true;
    try {
      const r = await pedir(ruta, { metodo: 'PUT', datos: { activo: encender, nombres: elegidos, avisar: aviso.checked } });
      if (r.fallaron.length) avisar(`No se pudo con ${r.fallaron.join(', ')}. Tiene que haber entrado al servidor al menos una vez.`, true);
      if (r.activo !== activo) avisar(r.activo ? 'Comandos activados.' : 'Comandos desactivados.');
      ({ activo, nombres, pendientes } = r);
    } catch (err) {
      avisar(err.message, true);
    }
    lista.inert = false;
    dibujar();
  }

  async function cargar() {
    try {
      const [r, jugadores] = await Promise.all([pedir(ruta), pedir(`/servidores/${s.id}/jugadores`)]);
      ({ activo, nombres, pendientes } = r);
      conocidos = jugadores.map((j) => j.nombre).filter(Boolean);
      dibujar();
    } catch (err) {
      estado.textContent = err.message;
    }
  }

  cargar();
  return {
    el: [
      h('section', { className: 'bloques comandos' }, h('h2', {}, 'Comandos en el juego'),
        h('p', { className: 'suave' }, 'Permite usar /gamemode, /give, /tp y los demás desde el chat, solo a los jugadores de la lista.'),
        h('div', { className: 'fila' }, interruptor, estado),
        h('label', { className: 'tilde' }, aviso, h('span', {}, 'Avisar en el chat del juego al activarlos o desactivarlos'))),
      h('section', { className: 'bloques comandos' }, h('h2', {}, 'Quién los puede usar'),
        lista,
        h('form', {
          className: 'linea',
          onsubmit: (e) => {
            e.preventDefault();
            const n = nuevo.value.trim();
            if (!NOMBRE.test(n)) {
              avisar('Ese nombre no es válido. Los de Bedrock empiezan con un punto.', true);
              return;
            }
            nuevo.value = '';
            if (!nombres.some(igual(n))) guardar(activo, [...nombres, n]);
          },
        }, nuevo, h('button', { className: 'boton' }, 'Agregar'))),
      s.tipo !== 'forge' && h('section', { className: 'bloques comandos' }, h('h2', {}, 'Ver inventarios'),
        h('p', { className: 'suave' }, 'Los de la lista pueden abrir el inventario de cualquier jugador, aunque esté desconectado, y mover cosas como en un cofre. Si está desconectado, cerralo antes de que entre: lo que cambies después se puede perder.'),
        h('p', {}, h('code', {}, '/view inv nombre'), ' muestra el inventario y la armadura.'),
        h('p', {}, h('code', {}, '/view echest nombre'), ' muestra el cofre de Ender.')),
    ].filter(Boolean),
  };
}
