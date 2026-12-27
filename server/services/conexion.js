import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import ssh2 from 'ssh2';
import { olvidarAyudante } from '../ayudante.js';
import { CONFIG, RAIZ } from '../config.js';
import { AppError } from '../errores.js';
import { cerrar, probar } from '../ssh.js';
import { hayTareas } from '../tareas.js';
import { olvidarEstado } from './servidores.js';

const HOST = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/i;
const USUARIO = /^[a-z_][a-z0-9_-]{0,31}$/;

const rutaClave = () => CONFIG.ssh.keyPath && path.resolve(RAIZ, CONFIG.ssh.keyPath);
const hayClave = () => Boolean(rutaClave()) && fs.existsSync(rutaClave());
const hayHost = () => HOST.test(CONFIG.ssh.host || '') && CONFIG.ssh.host !== 'x.x.x.x';

/** Lo que la pantalla necesita saber. La clave no se devuelve nunca. */
export const verConexion = () => ({
  falta: !hayHost() || !hayClave(),
  host: hayHost() ? CONFIG.ssh.host : '',
  usuario: CONFIG.ssh.username,
  puerto: CONFIG.ssh.port,
  tieneClave: hayClave(),
  eula: CONFIG.eula,
});

export function validarClave(texto) {
  if (typeof texto !== 'string' || !texto.trim() || texto.length > 20000) throw new AppError('Elegí el archivo de la clave SSH.');
  const clave = ssh2.utils.parseKey(texto);
  if (clave instanceof Error) {
    throw new AppError(/encrypted|passphrase/i.test(clave.message)
      ? 'Esa clave tiene contraseña. Hace falta una sin contraseña.'
      : 'Ese archivo no es una clave SSH privada.');
  }
  if (![clave].flat()[0].isPrivateKey()) throw new AppError('Esa es la clave pública. Elegí la privada: suele terminar en .key y no en .pub.');
  return texto;
}

export function validarDestino({ host, usuario, puerto }) {
  const destino = { host: String(host ?? '').trim(), username: String(usuario || 'ubuntu').trim(), port: Number(puerto || 22) };
  if (!HOST.test(destino.host) || (/^[\d.]+$/.test(destino.host) && !/^(\d{1,3}\.){3}\d{1,3}$/.test(destino.host))) {
    throw new AppError('La IP no es válida. Tiene que ser como 203.0.113.10.');
  }
  if (!USUARIO.test(destino.username)) throw new AppError('El usuario no es válido.');
  if (!Number.isInteger(destino.port) || destino.port < 1 || destino.port > 65535) throw new AppError('El puerto no es válido.');
  return destino;
}

/** Cambia o agrega valores en el .env y deja lo demás como estaba. */
export function editarEnv(texto, valores) {
  const lineas = texto.replaceAll('\r\n', '\n').replace(/\n+$/, '').split('\n').filter((l, i, todas) => l || todas.length > 1);
  for (const [nombre, valor] of Object.entries(valores)) {
    const i = lineas.findIndex((l) => l.startsWith(`${nombre}=`));
    if (i >= 0) lineas[i] = `${nombre}=${valor}`;
    else lineas.push(`${nombre}=${valor}`);
  }
  return `${lineas.join('\n')}\n`;
}

/** Prueba la conexión y, solo si entra, la guarda en esta PC. */
export async function guardarConexion(pedido) {
  if (hayTareas()) throw new AppError('Hay una tarea en curso. Esperá a que termine.', 409);
  const destino = validarDestino(pedido);
  if (!pedido.clave && !hayClave()) throw new AppError('Elegí el archivo de la clave SSH.');
  const eula = CONFIG.eula || pedido.eula === true;
  if (!eula) throw new AppError('Para usar los servidores hay que aceptar el EULA de Minecraft.');
  const clave = pedido.clave ? validarClave(pedido.clave) : fs.readFileSync(rutaClave());
  await probar(destino, clave);

  const valores = { SSH_HOST: destino.host, SSH_PORT: destino.port, SSH_USER: destino.username, EULA_ACEPTADO: 'true' };
  if (pedido.clave) {
    // El nombre sale del contenido: una clave nueva nunca pisa a la anterior.
    const huella = crypto.createHash('sha256').update(clave).digest('hex').slice(0, 8);
    valores.SSH_KEY_PATH = `clave-${huella}.key`;
    fs.writeFileSync(path.join(RAIZ, valores.SSH_KEY_PATH), clave, { mode: 0o600 });
  }
  if (!process.env.CARPETA_VM && destino.username !== 'ubuntu') {
    valores.CARPETA_VM = destino.username === 'root' ? '/root/minecraft' : `/home/${destino.username}/minecraft`;
  }
  const env = path.join(RAIZ, '.env');
  fs.writeFileSync(env, editarEnv(fs.existsSync(env) ? fs.readFileSync(env, 'utf8') : '', valores));

  Object.assign(CONFIG.ssh, destino, valores.SSH_KEY_PATH && { keyPath: valores.SSH_KEY_PATH });
  Object.assign(CONFIG, { eula }, valores.CARPETA_VM && { carpetaVm: valores.CARPETA_VM });
  cerrar();
  olvidarAyudante();
  olvidarEstado();
}
