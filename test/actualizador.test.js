import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { crearActualizador } from '../server/services/actualizador.js';

const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar';
const paquete = (version, extra = {}) =>
  JSON.stringify({ name: 'gestor-minecraft', version, repository: 'alguien/gestor', dependencies: {}, ...extra });

async function escenario(t, { nuevo, romper = false, descargado = nuevo }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gestor ñ '));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const raiz = path.join(tmp, 'app');
  const repo = path.join(tmp, 'gestor-main');
  for (const c of [raiz, repo]) fs.mkdirSync(path.join(c, 'server'), { recursive: true });
  fs.writeFileSync(path.join(raiz, 'package.json'), paquete('1.0.0'));
  fs.writeFileSync(path.join(raiz, 'server', 'index.js'), 'viejo');
  fs.writeFileSync(path.join(raiz, 'server', 'sobra.js'), 'viejo');
  fs.writeFileSync(path.join(raiz, '.env'), 'SECRETO=1');
  fs.writeFileSync(path.join(raiz, 'mia.key'), 'clave');
  fs.writeFileSync(path.join(repo, 'package.json'), descargado);
  fs.writeFileSync(path.join(repo, 'server', 'index.js'), 'nuevo');
  fs.writeFileSync(path.join(repo, '.env'), 'PISADO=1');
  const { stdout, error, status } = spawnSync(TAR, ['-czf', '-', 'gestor-main'], { cwd: tmp });
  if (error) throw error;
  assert.equal(status, 0);
  const servidor = http.createServer((req, res) => {
    if (req.url === '/alguien/gestor/main/package.json') res.end(nuevo);
    else if (req.url === '/alguien/gestor/tar.gz/refs/heads/main') res.end(romper ? stdout.subarray(0, 150) : stdout);
    else res.writeHead(404).end();
  });
  await new Promise((r) => servidor.listen(0, '127.0.0.1', r));
  t.after(() => servidor.close());
  const url = `http://127.0.0.1:${servidor.address().port}`;
  const leer = (n) => fs.readFileSync(path.join(raiz, n), 'utf8');
  return { raiz, leer, act: crearActualizador({ raiz, crudo: url, codigo: url }) };
}

test('instala la versión nueva sin tocar lo propio de la PC', async (t) => {
  const { raiz, leer, act } = await escenario(t, { nuevo: paquete('1.10.0', { novedades: ['Algo'], dependencies: { a: '1' } }) });
  const r = await act.buscar();
  assert.deepEqual([r.hay, r.version, r.novedades], [true, '1.10.0', ['Algo']]);
  await act.aplicar();
  assert.equal(leer('server/index.js'), 'nuevo');
  assert.equal(fs.existsSync(path.join(raiz, 'server', 'sobra.js')), false);
  assert.equal(leer('.env'), 'SECRETO=1');
  assert.equal(leer('mia.key'), 'clave');
  assert.ok(fs.existsSync(path.join(raiz, '.instalar')));
  assert.equal(fs.existsSync(path.join(raiz, '.actualizacion')), false);
});

test('la misma versión no ofrece nada', async (t) => {
  const { act } = await escenario(t, { nuevo: paquete('1.0.0') });
  assert.equal((await act.buscar()).hay, false);
  await assert.rejects(act.aplicar(), /última versión/);
});

test('una descarga cortada no cambia nada', async (t) => {
  const { leer, act } = await escenario(t, { nuevo: paquete('2.0.0'), romper: true });
  await assert.rejects(act.aplicar(), /incompleta/);
  assert.equal(leer('server/index.js'), 'viejo');
  assert.match(leer('package.json'), /1\.0\.0/);
});

test('no instala un paquete de otra versión que la anunciada', async (t) => {
  const { leer, act } = await escenario(t, { nuevo: paquete('2.0.0'), descargado: paquete('0.9.0') });
  await assert.rejects(act.aplicar(), /versión/);
  assert.equal(leer('server/index.js'), 'viejo');
  assert.match(leer('package.json'), /1\.0\.0/);
});

test('si se llena el disco al instalar, recupera la copia sin volver a copiar datos', async (t) => {
  const { raiz, leer, act } = await escenario(t, { nuevo: paquete('2.0.0') });
  const copiar = fs.cpSync;
  t.mock.method(fs, 'cpSync', (desde, hasta, opciones) => {
    if (hasta === path.join(raiz, 'server')) throw new Error('Sin espacio');
    return copiar(desde, hasta, opciones);
  });
  await assert.rejects(act.aplicar(), /volví a la versión anterior/);
  assert.equal(leer('server/index.js'), 'viejo');
  assert.match(leer('package.json'), /1\.0\.0/);
});

test('rechaza un repo que no es el del gestor', async (t) => {
  const { act } = await escenario(t, { nuevo: JSON.stringify({ name: 'otro', version: '9.0.0' }) });
  await assert.rejects(act.buscar(), /no es el del Gestor/);
});
