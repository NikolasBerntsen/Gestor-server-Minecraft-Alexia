import assert from 'node:assert/strict';
import test from 'node:test';
import { SERVIDORES } from '../server/config.js';
import { armarCompose, OPCIONES_INICIALES, validarOpciones } from '../server/services/compose.js';
import { elegirVersion, sirveEnBedrock } from '../server/services/modrinth.js';
import { comparar, elegirJava } from '../server/services/versiones.js';

const config = { minecraft: '1.20.1', forge: '47.4.32', java: 17, memoria: 8, opciones: OPCIONES_INICIALES };

test('arma el servidor Forge con su Java', () => {
  const { mc } = armarCompose(SERVIDORES.modeado, config, true).services;
  assert.equal(mc.image, 'itzg/minecraft-server:java17');
  assert.deepEqual(mc.ports, ['25565:25565']);
  assert.equal(mc.environment.FORGE_VERSION, '47.4.32');
});

test('el vanilla no lleva Forge', () => {
  const { mc } = armarCompose(SERVIDORES.vanilla, config, true).services;
  assert.equal(mc.environment.TYPE, 'VANILLA');
  assert.equal('FORGE_VERSION' in mc.environment, false);
});

test('sin EULA no hay servidor', () => {
  assert.throws(() => armarCompose(SERVIDORES.vanilla, config, false), /EULA/);
});

test('un $ en el nombre queda literal para Compose', () => {
  const c = { ...config, opciones: { ...OPCIONES_INICIALES, motd: 'Gana $100 ${HOME}' } };
  assert.equal(armarCompose(SERVIDORES.vanilla, c, true).services.mc.environment.MOTD, 'Gana $$100 $${HOME}');
});

test('valida las opciones', () => {
  assert.throws(() => validarOpciones({ ...OPCIONES_INICIALES, vision: 0 }), /visión/);
  assert.throws(() => validarOpciones({ ...OPCIONES_INICIALES, dificultad: 'x' }), /dificultad/);
  assert.equal(validarOpciones({ ...OPCIONES_INICIALES, motd: 'a\nb' }).motd, 'a b');
});

test('compara versiones viejas y nuevas', () => {
  assert.ok(comparar('26.1', '1.21.11') > 0);
  assert.ok(comparar('1.9', '1.12.2') < 0);
  assert.equal(comparar('1.20', '1.20.0'), 0);
});

test('elige el Java disponible más cercano', () => {
  assert.deepEqual([8, 16, 17, 21, 25].map(elegirJava), [8, 16, 17, 21, 25]);
});

test('crossplay suma Geyser y los puertos de Bedrock, sin Forge', () => {
  for (const s of [SERVIDORES.vanilla, SERVIDORES.crossplay]) {
    const { mc } = armarCompose(s, { ...config, forge: null, crossplay: true }, true).services;
    assert.equal(mc.environment.TYPE, 'FABRIC');
    assert.match(mc.environment.MODRINTH_PROJECTS, /geyser,floodgate/);
    assert.deepEqual(mc.ports, ['25565:25565', '19132:19132/udp', '19132:19132/tcp']);
  }
});

test('solo acepta mods que alcanza con tener en el servidor', () => {
  assert.deepEqual(['server_only', 'client_or_server_prefers_both', 'client_and_server', 'client_only', 'unknown', undefined].map(sirveEnBedrock),
    ['si', 'si', 'no', 'no', 'duda', 'duda']);
  const v = (environment, version_type) => ({ environment, version_type });
  assert.equal(elegirVersion([v('client_and_server', 'release')]), null);
  assert.equal(elegirVersion([v('server_only', 'beta'), v('server_only', 'release')]).version_type, 'release');
});
