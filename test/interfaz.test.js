import assert from 'node:assert/strict';
import test from 'node:test';
import { enviar, subir } from '../public/js/api.js';

test('una respuesta cortada no confirma la actualización', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('{"ok":'));
  await assert.rejects(enviar('/actualizacion'), /respuesta/i);
});

test('dos archivos con el mismo nombre no se pisan en una subida', async () => {
  const archivos = [{ name: 'mod.jar', size: 1 }, { name: 'mod.jar', size: 2 }];
  await assert.rejects(subir(archivos, () => {}), /mismo nombre/i);
});

test('si falta el identificador de una subida no sigue con otro grupo de mods', async (t) => {
  const anterior = globalThis.XMLHttpRequest;
  t.after(() => {
    if (anterior) globalThis.XMLHttpRequest = anterior;
    else delete globalThis.XMLHttpRequest;
  });
  let pedidos = 0;
  globalThis.XMLHttpRequest = class {
    upload = {};
    open() {}
    setRequestHeader() {}
    send() {
      pedidos++;
      this.status = 200;
      this.responseText = '{"subida":';
      this.onload();
    }
  };
  await assert.rejects(subir([{ name: 'a.jar', size: 1 }, { name: 'b.jar', size: 1 }], () => {}), /subir/i);
  assert.equal(pedidos, 1);
});
