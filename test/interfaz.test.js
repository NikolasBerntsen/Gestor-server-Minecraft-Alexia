import assert from 'node:assert/strict';
import test from 'node:test';
import { enviar, subir } from '../public/js/api.js';
import { mensajeDiscord } from '../public/js/conexion.js';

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

test('el mensaje para Discord lleva las dos direcciones y no rompe el formato', () => {
  const s = { tipo: 'vanilla', crossplay: true, direccion: '192.0.2.1', puertos: { bedrock: 19132 }, config: { minecraft: '26.4.1' }, opciones: { motd: '§6Mi_server*', descripcion: '' } };
  const m = mensajeDiscord(s);
  assert.match(m, /^# Mi\\_server\\\*\n/);
  assert.equal(m.match(/`192\.0\.2\.1`/g).length, 2);
  assert.match(m, /Puerto: `19132`/);
  assert.doesNotMatch(m, /\n\n\n/);
  assert.doesNotMatch(mensajeDiscord({ ...s, crossplay: false }), /Bedrock/);
});
