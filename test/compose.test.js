import assert from 'node:assert/strict';
import test from 'node:test';
import { SERVIDORES } from '../server/config.js';
import { armarCompose, armarMotd, OPCIONES_INICIALES, validarOpciones } from '../server/services/compose.js';
import { conDependencias, elegirVersion, modsRecetas, sirveEnBedrock, versionSkins } from '../server/services/modrinth.js';
import { comparar, elegirJava, listarForge } from '../server/services/versiones.js';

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
  assert.equal(mc.environment.SPAWN_PROTECTION, '0');
  assert.equal(mc.environment.ALLOW_FLIGHT, 'true');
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

test('Forge respeta el mínimo de Ajustes también al validar un modpack', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => ({
    ok: true,
    json: async () => url.endsWith('promotions_slim.json') ? { promos: {} } : {
      '1.6.4': ['1.6.4-9.11.1.965'],
      '1.7.10': ['1.7.10-10.13.4.1614-1.7.10'],
    },
  }));
  assert.deepEqual((await listarForge('1.7.10')).todas, ['10.13.4.1614']);
  await assert.rejects(listarForge('1.6.4'), /1\.7\.10/);
  await assert.rejects(listarForge('constructor'), /Forge no tiene versión/);
});

test('dos proyectos de Modrinth no pueden pisarse el mismo archivo al bajar dependencias', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => ({
    ok: true,
    json: async () => url.includes('/projects?') ? [] : [{
      files: [{ filename: 'mod.jar', url, hashes: { sha512: url } }],
      dependencies: url.includes('/principal/') ? [{ project_id: 'lib', dependency_type: 'required' }] : [],
    }],
  }));
  await assert.rejects(conDependencias(['principal'], '1.20.1'), /mod\.jar/);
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

test('arma el nombre con color, negrita y segunda línea', () => {
  assert.equal(armarMotd(OPCIONES_INICIALES), 'Servidor de Minecraft');
  assert.equal(armarMotd({ ...OPCIONES_INICIALES, color: '6', negrita: true, descripcion: 'Hola' }), '§6§lServidor de Minecraft\n§rHola');
  assert.throws(() => validarOpciones({ ...OPCIONES_INICIALES, color: 'k' }), /color/);
});

test('el mod de skins usa la versión justa o, desde la 26, la de su base', async (t) => {
  const v = (id, juego, version_type = 'release') => ({ id, game_versions: [juego], version_type, files: [{ primary: true, filename: `${id}.jar`, hashes: {} }] });
  const pedidos = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    pedidos.push(url);
    return { ok: true, json: async () => [v('b', '26.5', 'beta'), v('a', '26.4'), v('c', '1.21')] };
  });
  assert.deepEqual(await versionSkins('26.4.1', 'forge'), { skinsMod: 'a', skinsArchivo: 'a.jar' });
  assert.match(pedidos[0], /forge/);
  assert.equal((await versionSkins('26.5', 'fabric')).skinsMod, null);
  assert.equal((await versionSkins('1.21.4', 'fabric')).skinsMod, null);
});

test('todos los servidores llevan el mod de skins', () => {
  const env = (id, extra) => armarCompose(SERVIDORES[id], { ...config, skinsMod: 'a', ...extra }, true).services.mc.environment;
  assert.deepEqual([env('vanilla').TYPE, env('vanilla').MODRINTH_PROJECTS], ['FABRIC', 'fabric-api,skinrestorer:a']);
  assert.deepEqual([env('modeado').TYPE, env('modeado').MODRINTH_PROJECTS], ['FORGE', 'skinrestorer:a']);
  assert.equal(env('crossplay', { crossplay: true }).MODRINTH_PROJECTS, 'fabric-api,geyser,floodgate,skinrestorer:a');
  assert.equal(env('vanilla', { skinsMod: null }).TYPE, 'VANILLA');
  assert.equal('MODRINTH_PROJECTS' in env('modeado', { skinsMod: null }), false);
});

test('JEI va al servidor con lo que necesita, solo donde hace falta', async (t) => {
  const v = (project_id, dependencies = []) => ({ id: `v-${project_id}`, project_id, version_type: 'beta', dependencies, files: [{ filename: `${project_id}.jar`, hashes: {} }] });
  const pide = (project_id, dependency_type = 'required') => ({ project_id, dependency_type });
  let hayConfig = true;
  t.mock.method(globalThis, 'fetch', async (url) => ({
    ok: true,
    json: async () => {
      if (url.includes('/project/jei/')) return [v('J', [pide('M'), pide('P7dR8mSH'), pide('X', 'optional')])];
      return hayConfig ? [v('M')] : [];
    },
  }));
  const recetas = await modsRecetas('26.4.1');
  assert.deepEqual(recetas, { proyectos: ['J:v-J', 'M:v-M'], archivos: ['J.jar', 'M.jar'] });
  assert.equal(await modsRecetas('1.20.1'), null);
  hayConfig = false;
  assert.equal(await modsRecetas('26.4.1'), null);
  const { TYPE, MODRINTH_PROJECTS } = armarCompose(SERVIDORES.vanilla, { ...config, recetas }, true).services.mc.environment;
  assert.deepEqual([TYPE, MODRINTH_PROJECTS], ['FABRIC', 'fabric-api,J:v-J,M:v-M']);
});
