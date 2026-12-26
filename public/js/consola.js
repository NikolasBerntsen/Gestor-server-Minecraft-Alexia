import { enviar } from './api.js';
import { avisar, h } from './dom.js';

const MAX_LINEAS = 2000;
const COLORES = /\x1b\[[0-9;?]*[a-zA-Z]|§[0-9a-fk-or]/g;

export function vistaConsola(s) {
  const pantalla = h('pre', { className: 'consola', tabIndex: 0, 'aria-label': 'Consola del servidor' });
  const historial = [];
  let posicion = 0;
  let resto = '';
  let fuente = null;
  let reintento = null;

  function escribir(texto, clase = '') {
    const abajo = pantalla.scrollHeight - pantalla.scrollTop - pantalla.clientHeight < 40;
    pantalla.append(h('div', { className: clase }, texto || ' '));
    while (pantalla.childElementCount > MAX_LINEAS) pantalla.firstChild.remove();
    if (abajo) pantalla.scrollTop = pantalla.scrollHeight;
  }

  function recibir(texto) {
    const lineas = (resto + texto).split('\n');
    resto = lineas.pop();
    for (const cruda of lineas) {
      const linea = cruda.replace(COLORES, '').replace(/\r/g, '').replace(/^>\.*\s?/, '');
      if (linea.trim()) escribir(linea, /\/(ERROR|FATAL)\]|^\[ERROR\]/.test(linea) ? 'error' : /\/WARN\]/.test(linea) ? 'alerta' : '');
    }
  }

  function conectar() {
    if (!s.config) {
      escribir('Todavía no hay nada para mostrar. Elegí la versión en Ajustes y prendé el servidor.');
      return;
    }
    fuente = new EventSource(`/api/servidores/${s.id}/consola`);
    fuente.onopen = () => {
      pantalla.replaceChildren();
      resto = '';
    };
    fuente.onmessage = (e) => recibir(JSON.parse(e.data));
    // Al apagarse el contenedor los logs terminan: se vuelve a enganchar por si lo prenden de nuevo.
    const cortar = () => {
      fuente.close();
      reintento = setTimeout(conectar, 4000);
    };
    fuente.addEventListener('fin', cortar);
    fuente.onerror = cortar;
  }

  const entrada = h('input', {
    type: 'text', placeholder: 'Escribí un comando, por ejemplo: say hola', 'aria-label': 'Comando', autocomplete: 'off', spellcheck: false,
    onkeydown: (e) => {
      if (!['ArrowUp', 'ArrowDown'].includes(e.key) || !historial.length) return;
      e.preventDefault();
      posicion = Math.max(0, Math.min(historial.length, posicion + (e.key === 'ArrowUp' ? -1 : 1)));
      entrada.value = historial[posicion] ?? '';
    },
  });
  const formulario = h('form', {
    className: 'linea',
    onsubmit: async (e) => {
      e.preventDefault();
      const comando = entrada.value.trim();
      if (!comando) return;
      historial.push(comando);
      posicion = historial.length;
      entrada.value = '';
      escribir(`> ${comando}`, 'propio');
      try {
        const respuesta = await enviar(`/servidores/${s.id}/comando`, { comando });
        if (typeof respuesta === 'string' && respuesta) escribir(respuesta.replace(COLORES, ''), 'propio');
      } catch (err) {
        avisar(err.message, true);
      }
    },
  }, entrada, h('button', { className: 'boton principal' }, 'Enviar'));

  conectar();
  return {
    el: [pantalla, formulario],
    cerrar: () => {
      clearTimeout(reintento);
      fuente?.close();
    },
  };
}
