import { enviar, pedir } from './api.js';
import { avisar, boton, h, preguntar } from './dom.js';

const CADA = 6 * 60 * 60 * 1000;
const cartel = document.getElementById('novedad');
let postergada = null;

const detalle = (a) => a.novedades?.length > 0 && h('ul', {}, a.novedades.map((n) => h('li', {}, n)));

function mostrarCartel(a) {
  cartel.hidden = !a.hay || a.version === postergada;
  if (cartel.hidden) return;
  cartel.replaceChildren(
    h('strong', {}, `Hay una versión nueva del gestor: ${a.version}`),
    boton('Más tarde', () => {
      postergada = a.version;
      cartel.hidden = true;
    }, 'fantasma'),
    boton('Ver y actualizar', () => ofrecer(a), 'principal'));
}

async function ofrecer(a) {
  const si = await preguntar({
    titulo: `Actualizar a la versión ${a.version}`,
    cuerpo: [
      detalle(a),
      h('p', { className: 'suave' }, 'El gestor se cierra y se vuelve a abrir solo. Los servidores de Minecraft siguen como están, y tu clave y tus datos no se tocan.'),
    ],
    botones: [{ texto: 'Actualizar ahora', valor: true }],
  });
  if (si) actualizar();
}

async function actualizar() {
  cartel.replaceChildren(h('strong', {}, 'Descargando la actualización'));
  cartel.hidden = false;
  try {
    const { inicio } = await pedir('/whoami');
    await enviar('/actualizacion');
    cartel.replaceChildren(h('strong', {}, 'Actualizado. Volviendo a abrir el gestor'));
    // Si hay librerías nuevas, start.bat las instala antes de abrir y puede tardar.
    for (let i = 0; i < 120; i += 1) {
      await new Promise((r) => setTimeout(r, 1000));
      const otro = await pedir('/whoami').catch(() => null);
      if (otro && otro.inicio !== inicio) {
        window.location.reload();
        return;
      }
    }
    cartel.replaceChildren(h('strong', {}, 'La actualización está instalada. Abrí el gestor de nuevo desde el acceso directo.'));
  } catch (err) {
    cartel.hidden = true;
    avisar(err.message, true);
  }
}

export async function abrirConfiguracion() {
  const estado = h('p', { role: 'status' });
  let encontrada = null;
  const instalar = boton('Actualizar ahora', () => {
    estado.closest('dialog').close();
    actualizar();
  }, 'principal', { hidden: true });
  const version = h('dd', {}, '');
  const novedades = h('div');
  async function buscar() {
    estado.textContent = 'Buscando actualizaciones';
    novedades.replaceChildren();
    instalar.hidden = true;
    buscador.disabled = true;
    try {
      encontrada = await pedir('/actualizacion');
      version.textContent = encontrada.actual;
      if (!encontrada.conectado) estado.textContent = 'Todavía no está conectado a un repositorio de GitHub.';
      else if (!encontrada.hay) estado.textContent = 'Tenés la última versión.';
      else {
        estado.textContent = `Hay una versión nueva: ${encontrada.version}`;
        novedades.replaceChildren(...[detalle(encontrada)].filter(Boolean));
        instalar.hidden = false;
      }
    } catch (err) {
      estado.textContent = err.message;
    }
    buscador.disabled = false;
  }
  const buscador = boton('Buscar actualizaciones', buscar);
  buscar();
  await preguntar({
    titulo: 'Configuración',
    cuerpo: [
      h('dl', { className: 'datos' }, h('dt', {}, 'Versión del gestor'), version),
      estado, novedades, h('div', { className: 'fila' }, buscador, instalar,
        boton('Cambiar la VM o la clave', () => window.location.replace('/?conexion'))),
    ],
    botones: [], cancelar: 'Cerrar',
  });
}

/** Busca al abrir y cada tanto. Si falla (sin internet, por ejemplo) no molesta. */
export function vigilarActualizaciones() {
  const mirar = () => pedir('/actualizacion').then(mostrarCartel, () => {});
  mirar();
  setInterval(mirar, CADA);
}
