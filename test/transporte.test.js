import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { AppError } from '../server/errores.js';

// Ejecuta las rutas de control sin abrir puertos ni cargar la configuración de la PC.
function panel() {
  const codigo = fs.readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
  const rutas = [];
  const app = {
    disable() {}, get() {}, listen: () => new EventEmitter(),
    post: (ruta, accion) => rutas.push({ ruta, accion }),
    use: (ruta, ...acciones) => {
      if (typeof ruta === 'function') rutas.push({ accion: ruta });
      else for (const accion of acciones) rutas.push({ prefijo: ruta, accion });
    },
  };
  vm.runInNewContext(codigo.replace(/^import .*$/gm, ''), {
    CONFIG: {}, RAIZ: '', path: { join() {} }, process: new EventEmitter(), setTimeout() {},
    express: Object.assign(() => app, { static() {} }),
    crearActualizador: () => ({ aplicar: () => new Promise(() => {}) }),
    hayTareas: () => false, api: (_req, res) => { res.statusCode = 200; },
  });
  return (url) => {
    const req = { method: 'POST', headers: { host: 'localhost', 'x-gestor': '1' } };
    const res = Object.assign(new EventEmitter(), {
      statusCode: 200, setHeader() {}, json() {}, status(c) { this.statusCode = c; return this; },
    });
    const pasos = rutas.filter(({ ruta, prefijo }) => (!ruta || ruta === url) && (!prefijo || url.startsWith(prefijo)));
    const next = () => pasos.shift().accion(req, res, next);
    next();
    return res;
  };
}

for (const ruta of ['/api/actualizacion', '/api/salir']) {
  test(`${ruta} espera una subida en curso y después impide escrituras`, () => {
    const enviar = panel();
    const subida = enviar('/api/subidas');
    assert.equal(enviar(ruta).statusCode, 409);
    subida.emit('close');
    assert.equal(enviar(ruta).statusCode, 200);
    assert.equal(enviar('/api/servidores/vanilla/limpiar').statusCode, 409);
  });
}

test('SSH distingue un comando rápido de un corte sin código de salida', async () => {
  const codigo = fs.readFileSync(new URL('../server/ssh.js', import.meta.url), 'utf8');
  const ejecutar = vm.runInNewContext(
    codigo.replace(/^import .*$/gm, '').replace(/^export /gm, '') + '\ncliente = simulado; ejecutar',
    {
      path: { join() {} }, RAIZ: '', AppError, Buffer, setTimeout, clearTimeout,
      simulado: {
        exec(comando, listo) {
          const canal = Object.assign(new EventEmitter(), { stderr: new EventEmitter() });
          listo(null, canal);
          if (comando === 'rapido') canal.emit('exit', 0);
          setImmediate(() => canal.emit('close', comando === 'rapido' ? 0 : undefined));
        }
      },
    },
  );
  assert.equal((await ejecutar('rapido')).codigo, 0);
  await assert.rejects(ejecutar('corte'), /Se cortó/);
});
