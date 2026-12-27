import assert from 'node:assert/strict';
import test from 'node:test';
import ssh2 from 'ssh2';
import { editarEnv, validarClave, validarDestino } from '../server/services/conexion.js';

test('acepta solo una clave privada sin contraseña', () => {
  const crear = (opciones) => ssh2.utils.generateKeyPairSync('ed25519', opciones);
  const clave = crear();
  assert.equal(validarClave(clave.private), clave.private);
  assert.throws(() => validarClave(clave.public), /pública/);
  assert.throws(() => validarClave(crear({ passphrase: 'x', cipher: 'aes256-cbc' }).private), /contraseña/);
  assert.throws(() => validarClave('hola'), /no es una clave/);
  assert.throws(() => validarClave(null), /Elegí/);
});

test('valida la IP, el usuario y el puerto', () => {
  assert.deepEqual(validarDestino({ host: ' 192.0.2.1 ' }), { host: '192.0.2.1', username: 'ubuntu', port: 22 });
  for (const host of ['', '192.0.2', '1.1.1.1\nX=1', 'http://a']) assert.throws(() => validarDestino({ host }), /IP/);
  assert.throws(() => validarDestino({ host: '192.0.2.1', usuario: 'a b' }), /usuario/);
  assert.throws(() => validarDestino({ host: '192.0.2.1', puerto: 70000 }), /puerto/);
});

test('el .env conserva lo que no se cambia', () => {
  assert.equal(editarEnv('', { SSH_HOST: 'a' }), 'SSH_HOST=a\n');
  assert.equal(editarEnv('# nota\r\nSSH_HOST=x\r\n\r\nPORT=1\r\n', { SSH_HOST: 'a', SSH_PORT: 22 }), '# nota\nSSH_HOST=a\n\nPORT=1\nSSH_PORT=22\n');
});
