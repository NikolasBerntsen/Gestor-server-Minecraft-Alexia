import { exec } from 'node:child_process';
import path from 'node:path';
import express from 'express';
import { CONFIG, RAIZ } from './config.js';
import { api } from './routes/api.js';
import { crearActualizador } from './services/actualizador.js';
import { cerrar } from './ssh.js';
import { hayTareas } from './tareas.js';

const FIRMA = 'gestor-minecraft';
// start.bat vuelve a abrir el gestor cuando sale con este código.
const REABRIR = 75;
const URL_PANEL = `http://localhost:${CONFIG.puerto}`;
const actualizador = crearActualizador({ raiz: RAIZ });
const inicio = String(Date.now());
let cerrando = false;
let escrituras = 0;
const app = express();
app.disable('x-powered-by');

// Otra página abierta en el navegador no puede usar el panel: se exige host local y un header propio.
app.use((req, res, next) => {
  const host = (req.headers.host || '').split(':')[0];
  const escribe = !['GET', 'HEAD'].includes(req.method);
  if (!['localhost', '127.0.0.1'].includes(host) || (escribe && req.headers['x-gestor'] !== '1')) {
    res.status(403).json({ error: 'Pedido no permitido.' });
    return;
  }
  if (escribe && cerrando) {
    res.status(409).json({ error: 'El gestor se está cerrando o actualizando.' });
    return;
  }
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'");
  next();
});

app.get('/api/whoami', (_req, res) => res.json({ app: FIRMA, inicio }));
app.get('/api/actualizacion', (_req, res, next) => actualizador.buscar().then((r) => res.json(r), next));
app.post('/api/actualizacion', async (_req, res, next) => {
  if (escrituras || hayTareas()) {
    res.status(409).json({ error: 'Hay una tarea en curso. Esperá a que termine para actualizar.' });
    return;
  }
  cerrando = true;
  try {
    res.json(await actualizador.aplicar());
    setTimeout(() => salir(REABRIR), 300);
  } catch (err) {
    cerrando = false;
    next(err);
  }
});
app.post('/api/salir', (_req, res) => {
  if (escrituras || hayTareas()) {
    res.status(409).json({ error: 'Hay una tarea en curso. Esperá a que termine para cerrar.' });
    return;
  }
  cerrando = true;
  res.json({ ok: true });
  setTimeout(() => salir(), 300);
});
app.use('/api', (req, res, next) => {
  if (!['GET', 'HEAD'].includes(req.method)) {
    escrituras += 1;
    res.once('close', () => { escrituras -= 1; });
  }
  next();
}, api);
app.use('/api', (_req, res) => res.status(404).json({ error: 'No existe.' }));
app.use(express.static(path.join(RAIZ, 'public')));

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status === 500) console.error(err);
  if (!res.headersSent) res.status(status).json({ error: status === 500 ? 'Error inesperado del gestor. Mirá la ventana negra.' : err.message });
});

function salir(codigo = 0) {
  cerrar();
  process.exit(codigo);
}

function abrirNavegador() {
  if (process.env.SIN_NAVEGADOR !== '1') exec(process.platform === 'win32' ? `start "" "${URL_PANEL}"` : `open "${URL_PANEL}"`);
}

const servidor = app.listen(CONFIG.puerto, '127.0.0.1', () => {
  console.log(`\n  Gestor de Minecraft: ${URL_PANEL}\n  VM: ${CONFIG.ssh.username}@${CONFIG.ssh.host}\n`);
  abrirNavegador();
});
servidor.requestTimeout = 0;
servidor.on('error', async (err) => {
  if (err.code !== 'EADDRINUSE') throw err;
  const otro = await fetch(`${URL_PANEL}/api/whoami`).then((r) => r.json()).catch(() => null);
  if (otro?.app === FIRMA) {
    console.log('  El gestor ya estaba abierto.');
    abrirNavegador();
    process.exit(0);
  }
  console.error(`  El puerto ${CONFIG.puerto} lo usa otro programa. Cambiá PORT en el archivo .env.`);
  process.exit(1);
});

process.on('SIGINT', () => salir());
process.on('SIGTERM', () => salir());
