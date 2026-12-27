import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Client } from 'ssh2';
import { CONFIG, RAIZ } from './config.js';
import { AppError } from './errores.js';

const ARCHIVO_HUELLA = path.join(RAIZ, 'known_host.json');
// OpenSSH acepta 10 canales por conexión; queda margen para los de SFTP.
const MAX_CANALES = 8;

let cliente = null;
let conectando = null;
let activos = 0;
const cola = [];

export const q = (valor) => `'${String(valor).replaceAll("'", `'\\''`)}'`;

function explicar(err) {
  const texto = err?.message || String(err);
  if (err?.code === 'ECONNREFUSED') return 'La VM rechazó la conexión SSH.';
  if (['EHOSTUNREACH', 'ENETUNREACH', 'ETIMEDOUT'].includes(err?.code) || /timed? ?out/i.test(texto))
    return 'No se puede llegar a la VM. Fijate si está encendida y si tenés internet.';
  if (/authentication methods failed/i.test(texto))
    return 'La VM rechazó la clave SSH. Fijate que sea la de esta VM y que el usuario esté bien.';
  if (/privateKey|parse/i.test(texto)) return 'No se pudo leer la clave SSH.';
  return texto;
}

// Confianza al primer uso: se anota la huella de la VM y, si después cambia, no se conecta.
function huellaValida({ host, port }, clave) {
  const huella = crypto.createHash('sha256').update(clave).digest('base64');
  const destino = `${host}:${port}`;
  let conocidas = {};
  if (fs.existsSync(ARCHIVO_HUELLA)) conocidas = JSON.parse(fs.readFileSync(ARCHIVO_HUELLA, 'utf8'));
  if (conocidas[destino]) return conocidas[destino] === huella;
  conocidas[destino] = huella;
  fs.writeFileSync(ARCHIVO_HUELLA, `${JSON.stringify(conocidas, null, 2)}\n`);
  return true;
}

function leerClave() {
  try {
    return fs.readFileSync(path.resolve(RAIZ, CONFIG.ssh.keyPath || ''));
  } catch {
    throw new AppError('No encuentro la clave SSH en esta PC. Cargala desde Configuración.', 502);
  }
}

function abrir(destino, privateKey) {
  return new Promise((resolve, reject) => {
    const c = new Client();
    let huellaMal = false;
    c.on('ready', () => resolve(c));
    c.on('error', (err) => {
      reject(new AppError(
        huellaMal
          ? 'La huella de la VM cambió. Si la recreaste, borrá known_host.json y volvé a abrir el gestor.'
          : explicar(err),
        502,
      ));
    });
    c.on('close', () => {
      if (cliente === c) cliente = null;
      reject(new AppError('La VM cerró la conexión SSH.', 502));
    });
    try {
      c.connect({
        host: destino.host,
        port: destino.port,
        username: destino.username,
        privateKey,
        keepaliveInterval: 10000,
        readyTimeout: 15000,
        hostVerifier: (clave) => {
          huellaMal = !huellaValida(destino, clave);
          return !huellaMal;
        },
      });
    } catch (err) {
      reject(new AppError(explicar(err), 502));
    }
  });
}

async function conectar() {
  if (cliente) return cliente;
  if (!conectando) {
    const intento = (async () => abrir(CONFIG.ssh, leerClave()))()
      .then((c) => {
        // Si mientras tanto cambiaron los datos de la VM, esta conexión ya no sirve.
        if (conectando !== intento) {
          c.end();
          throw new AppError('Cambió la conexión con la VM. Probá de nuevo.', 409);
        }
        cliente = c;
        return c;
      })
      .finally(() => {
        if (conectando === intento) conectando = null;
      });
    conectando = intento;
  }
  return conectando;
}

async function tomarCanal() {
  if (activos >= MAX_CANALES) await new Promise((seguir) => cola.push(seguir));
  else activos += 1;
  let suelto = false;
  return () => {
    if (suelto) return;
    suelto = true;
    const siguiente = cola.shift();
    if (siguiente) siguiente();
    else activos -= 1;
  };
}

async function abrirCanal(comando) {
  const soltar = await tomarCanal();
  try {
    const c = await conectar();
    const canal = await new Promise((resolve, reject) => {
      c.exec(comando, (err, s) => (err ? reject(new AppError(explicar(err), 502)) : resolve(s)));
    });
    canal.on('close', soltar);
    return canal;
  } catch (err) {
    soltar();
    throw err;
  }
}

/** Corre un comando hasta el final. `alSalir` recibe stdout a medida que llega. */
export async function ejecutar(comando, { timeout = 60000, alSalir } = {}) {
  const canal = await abrirCanal(comando);
  return new Promise((resolve, reject) => {
    const salida = [];
    const error = [];
    const reloj = setTimeout(() => {
      canal.close();
      reject(new AppError(`La VM tardó más de ${Math.round(timeout / 1000)} s en responder.`, 504));
    }, timeout);
    canal.on('data', (d) => {
      salida.push(d);
      alSalir?.(d);
    });
    canal.stderr.on('data', (d) => error.push(d));
    // ssh2 repite en close el código de exit, que puede llegar antes de terminar el await.
    canal.on('close', (codigo) => {
      clearTimeout(reloj);
      if (!Number.isInteger(codigo)) {
        reject(new AppError('Se cortó la conexión con la VM antes de terminar.', 502));
        return;
      }
      resolve({ codigo, salida: Buffer.concat(salida).toString(), error: Buffer.concat(error).toString() });
    });
  });
}

/** Sigue un comando que no termina solo (logs). Devuelve la función que lo corta. */
export async function seguir(comando, alSalir, alTerminar) {
  const canal = await abrirCanal(comando);
  canal.setEncoding('utf8');
  canal.on('data', alSalir);
  canal.stderr.on('data', alSalir);
  canal.on('close', alTerminar);
  return () => canal.close();
}

async function conSftp(accion) {
  const soltar = await tomarCanal();
  let sftp;
  try {
    const c = await conectar();
    sftp = await new Promise((resolve, reject) => {
      c.sftp((err, s) => (err ? reject(new AppError(explicar(err), 502)) : resolve(s)));
    });
    return await accion(sftp);
  } finally {
    sftp?.end();
    soltar();
  }
}

export const subir = (origen, ruta) => conSftp((sftp) => pipeline(origen, sftp.createWriteStream(ruta)));
export const bajar = (ruta, destino) => conSftp((sftp) => pipeline(sftp.createReadStream(ruta), destino));

/** Comprueba que se pueda entrar con esos datos, sin tocar la conexión en uso. */
export async function probar(destino, clave) {
  (await abrir(destino, clave)).end();
}

export function cerrar() {
  cliente?.end();
  cliente = null;
  conectando = null;
}
