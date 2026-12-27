import { enviar } from './api.js';
import { avisar, boton, h, zona } from './dom.js';

/** Pide los datos de la VM la primera vez, o para cambiarlos después. */
export function mostrarInstalacion(c) {
  let clave = null;
  const host = h('input', { type: 'text', value: c.host, placeholder: '203.0.113.10', required: true, autocomplete: 'off', spellcheck: false });
  const usuario = h('input', { type: 'text', value: c.usuario, autocomplete: 'off', spellcheck: false });
  const puerto = h('input', { type: 'number', value: c.puerto, min: 1, max: 65535 });
  const eula = h('input', { type: 'checkbox', required: true });
  const elegida = h('p', { role: 'status' }, c.tieneClave ? 'Ya hay una clave guardada en esta PC. Elegí otra solo si la querés cambiar.' : 'Todavía no elegiste la clave.');
  const estado = h('p', { role: 'status' });
  const guardar = h('button', { type: 'submit', className: 'boton principal' }, 'Conectar');

  const campo = (nombre, control, ayuda) =>
    h('label', { className: 'campo' }, h('span', {}, nombre), control, ayuda && h('span', { className: 'suave chico' }, ayuda));

  async function conectar(e) {
    e.preventDefault();
    if (!clave && !c.tieneClave) {
      avisar('Falta el archivo de la clave SSH.', true);
      return;
    }
    guardar.disabled = true;
    estado.textContent = 'Probando la conexión con la VM';
    try {
      await enviar('/conexion', { host: host.value, usuario: usuario.value, puerto: puerto.value, clave, eula: eula.checked });
      window.location.replace('/');
    } catch (err) {
      estado.textContent = '';
      avisar(err.message, true);
      guardar.disabled = false;
    }
  }

  document.getElementById('vm').textContent = '';
  document.getElementById('servidores').hidden = true;
  document.getElementById('panel').hidden = false;
  document.getElementById('pestanas').hidden = true;
  document.getElementById('vista').replaceChildren(h('form', { className: 'instalacion', onsubmit: conectar },
    h('h2', {}, 'Conectar con la VM'),
    h('p', { className: 'suave' }, 'Los datos se guardan solo en esta PC. No se suben a GitHub ni los toca una actualización.'),
    campo('IP de la VM', host, 'Es la misma que usan los jugadores para entrar.'),
    zona({
      texto: 'Soltá acá la clave SSH', detalle: 'El archivo privado, suele terminar en .key o .pem',
      alElegir: async ([archivo]) => {
        if (archivo.size > 20000) {
          avisar('Ese archivo es muy grande para ser una clave SSH.', true);
          return;
        }
        clave = await archivo.text();
        elegida.textContent = `Clave elegida: ${archivo.name}`;
      },
    }),
    elegida,
    h('details', {}, h('summary', {}, 'Usuario y puerto'),
      h('div', { className: 'campos' }, campo('Usuario', usuario, 'En Oracle con Ubuntu es ubuntu.'), campo('Puerto SSH', puerto))),
    !c.eula && h('label', { className: 'tilde' }, eula, h('span', {}, 'Acepto el ',
      h('a', { href: 'https://www.minecraft.net/eula', target: '_blank', rel: 'noopener' }, 'EULA de Minecraft'), '.')),
    h('div', { className: 'fila' }, guardar, !c.falta && boton('Cancelar', () => window.location.replace('/')), estado)));
  if (!c.host) host.focus();
}
