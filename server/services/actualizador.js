import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { createGunzip } from 'node:zlib';
import { AppError } from '../errores.js';
import { comparar } from './versiones.js';

const correr = promisify(execFile);
const RAMA = 'main';
const NOMBRE = 'gestor-minecraft';
const VERSION = /^\d+\.\d+\.\d+$/;
// Lo propio de cada PC: una actualización nunca lo toca.
const INTOCABLES = /^(\.env|known_host\.json|node_modules|\.git|\.actualizacion|\.anterior|\.instalar|.*\.(key|pem))$/i;

const leerPaquete = (carpeta) => JSON.parse(fs.readFileSync(path.join(carpeta, 'package.json'), 'utf8'));

/** Actualiza el gestor desde su repo: con git si la carpeta es un clon, y si no, bajando el código. */
export function crearActualizador({
  raiz,
  crudo = 'https://raw.githubusercontent.com',
  codigo = 'https://codeload.github.com',
}) {
  const conGit = fs.existsSync(path.join(raiz, '.git'));
  const actual = leerPaquete(raiz).version;

  async function git(...args) {
    try {
      const opciones = { cwd: raiz, timeout: 60000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } };
      return (await correr('git', args, opciones)).stdout.trim();
    } catch (err) {
      if (err.code === 'ENOENT') throw new AppError('Esta carpeta es un clon de Git, pero Git no está instalado.', 502);
      throw new AppError(`Git no pudo actualizar: ${(err.stderr || err.message).trim().split('\n').pop()}`, 502);
    }
  }

  function repo() {
    const valor = leerPaquete(raiz).repository;
    return /^[\w.-]+\/[\w.-]+$/.test(valor || '') ? valor : null;
  }

  async function bajar(url, timeout) {
    let r;
    try {
      r = await fetch(url, { signal: AbortSignal.timeout(timeout), cache: 'no-store' });
    } catch {
      throw new AppError('No pude conectarme a GitHub. Fijate si tenés internet.', 502);
    }
    if (r.status === 404) throw new AppError(`No encuentro el repositorio ${repo()}. Tiene que ser público.`, 502);
    if (!r.ok) throw new AppError(`GitHub respondió con un error (${r.status}). Probá más tarde.`, 502);
    return r;
  }

  async function publicado() {
    if (conGit) {
      if (!(await git('remote')).split('\n').includes('origin')) return null;
      await git('fetch', '--quiet', 'origin', RAMA);
      return JSON.parse(await git('show', 'FETCH_HEAD:package.json'));
    }
    return repo() && (await bajar(`${crudo}/${repo()}/${RAMA}/package.json`, 15000)).json();
  }

  async function buscar() {
    const nuevo = await publicado();
    if (!nuevo) return { actual, conectado: false, hay: false };
    if (nuevo.name !== NOMBRE || !VERSION.test(nuevo.version)) {
      throw new AppError('El repositorio configurado no es el del Gestor de Minecraft.', 502);
    }
    const novedades = Array.isArray(nuevo.novedades) ? nuevo.novedades.map(String).slice(0, 12) : [];
    return { actual, conectado: true, hay: comparar(nuevo.version, actual) > 0, version: nuevo.version, novedades };
  }

  async function descomprimir(origen, destino) {
    // El tar de Windows 10 y 11; el de Git Bash no entiende las rutas con C:.
    const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
    const proceso = spawn(tar, ['-xf', '-', '--strip-components=1'], { cwd: destino, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
    const fin = new Promise((resolve) => {
      proceso.on('error', () => resolve(-1));
      proceso.on('close', resolve);
    });
    // Se espera a tar aunque falle la descarga: mientras vive, Windows no deja borrar su carpeta.
    const [descarga, codigoTar] = await Promise.all([
      pipeline(origen, createGunzip(), proceso.stdin).then(() => true, () => false),
      fin,
    ]);
    if (!descarga || codigoTar !== 0) {
      throw new AppError('La descarga llegó incompleta. No cambié nada; probá de nuevo.', 502);
    }
  }

  function reemplazar(origen) {
    const anterior = path.join(raiz, '.anterior');
    fs.rmSync(anterior, { recursive: true, force: true });
    fs.mkdirSync(anterior);
    const partes = fs.readdirSync(origen).filter((n) => !INTOCABLES.test(n));
    for (const n of partes) {
      if (fs.existsSync(path.join(raiz, n))) fs.cpSync(path.join(raiz, n), path.join(anterior, n), { recursive: true });
    }
    const poner = (desde, n) => {
      fs.rmSync(path.join(raiz, n), { recursive: true, force: true });
      if (fs.existsSync(path.join(desde, n))) fs.cpSync(path.join(desde, n), path.join(raiz, n), { recursive: true });
    };
    try {
      for (const n of partes) poner(origen, n);
    } catch (err) {
      for (const n of partes) poner(anterior, n);
      throw new AppError(`No se pudo instalar y volví a la versión anterior (${err.message}).`, 500);
    }
    fs.rmSync(anterior, { recursive: true, force: true });
  }

  async function aplicar() {
    const { hay, version } = await buscar();
    if (!hay) throw new AppError('Ya tenés la última versión.', 409);
    const antes = JSON.stringify(leerPaquete(raiz).dependencies);
    if (conGit) {
      await git('pull', '--ff-only', '--quiet', 'origin', RAMA);
    } else {
      const armado = path.join(raiz, '.actualizacion');
      fs.rmSync(armado, { recursive: true, force: true, maxRetries: 5 });
      fs.mkdirSync(armado);
      try {
        const r = await bajar(`${codigo}/${repo()}/tar.gz/refs/heads/${RAMA}`, 120000);
        await descomprimir(Readable.fromWeb(r.body), armado);
        const nuevo = fs.existsSync(path.join(armado, 'package.json')) ? leerPaquete(armado) : {};
        if (nuevo.name !== NOMBRE || !fs.existsSync(path.join(armado, 'server', 'index.js'))) {
          throw new AppError('La descarga llegó incompleta. No cambié nada; probá de nuevo.', 502);
        }
        // cmd no encuentra las etiquetas de un .bat con fines de línea de Linux.
        const bat = path.join(armado, 'start.bat');
        if (fs.existsSync(bat)) fs.writeFileSync(bat, fs.readFileSync(bat, 'utf8').replace(/\r?\n/g, '\r\n'));
        reemplazar(armado);
      } finally {
        fs.rmSync(armado, { recursive: true, force: true, maxRetries: 5 });
      }
    }
    // start.bat instala las librerías nuevas antes de volver a abrir.
    if (JSON.stringify(leerPaquete(raiz).dependencies) !== antes) fs.writeFileSync(path.join(raiz, '.instalar'), '');
    return { version };
  }

  return { buscar, aplicar };
}
