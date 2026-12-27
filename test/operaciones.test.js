import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { AppError } from '../server/errores.js';
import * as tareas from '../server/tareas.js';
import { comparar } from '../server/services/versiones.js';

function servicios() {
  const contexto = vm.createContext({
    ...tareas, AppError, comparar, CONFIG: { ssh: {} }, PUERTOS: {}, OPCIONES_INICIALES: {},
    SERVIDORES: { modeado: { tipo: 'forge' }, vanilla: { tipo: 'vanilla' } },
    versionSkins: async () => ({ skinsMod: null, skinsArchivo: null }),
    resolver: async () => ({ java: 17 }), validarMemoria: Number, validarOpciones: (o) => o,
    vm: async (accion) => {
      if (accion === 'estado') return { servidores: [
        { id: 'modeado', config: { minecraft: '1.20.1' }, hay_mundo: true, estado: 'apagado' },
        { id: 'vanilla', config: {}, estado: 'prendido' },
      ] };
      if (accion === 'mods') return [];
      throw new Error('No se esperaba ejecutar ' + accion);
    },
  });
  for (const modulo of ['servidores', 'contenido']) {
    const fuente = fs.readFileSync(new URL(`../server/services/${modulo}.js`, import.meta.url), 'utf8');
    vm.runInContext(fuente.replace(/^import .*$/gm, '').replace(/^export /gm, ''), contexto);
  }
  return contexto;
}

test('un modpack no puede bajar Minecraft sin confirmación', async () => {
  const version = { minecraft: '1.19', forge: '41.0.0' };
  await assert.rejects(servicios().aplicarPack('modeado', { version, subida: 'a'.repeat(36) }), /más vieja/);
});

test('se revisa el mundo si se restauró mientras se consultaba la versión', async () => {
  const api = servicios();
  const estado = await api.vm('estado');
  estado.servidores[0].hay_mundo = false;
  const simular = api.vm;
  api.vm = async () => estado;
  api.resolver = async () => {
    api.vm = simular;
    vm.runInContext('olvidarEstado()', api);
    return { java: 17 };
  };
  await assert.rejects(api.configurar('modeado', { minecraft: '1.19' }), /más vieja/);
});

test('un error de validación de semilla no borra el mundo', async () => {
  const api = servicios();
  const simular = api.vm;
  const acciones = [];
  api.vm = async (accion) => {
    acciones.push(accion);
    if (accion === 'estado') return simular(accion);
  };
  api.validarOpciones = () => { throw new Error('Opciones inválidas'); };
  const { tarea } = api.limpiar('modeado', { que: 'mundo' });
  await new Promise(setImmediate);
  assert.equal(tareas.verTarea(tarea).estado, 'error');
  assert.deepEqual(acciones, ['estado']);
});

test('no se borran mods durante una restauración', async () => {
  const api = servicios();
  let terminar;
  tareas.lanzar('modeado', 'Restaurando', () => new Promise((resolve) => { terminar = resolve; }));
  try {
    await assert.rejects(async () => api.borrarMods('modeado', ['uno.jar']), { status: 409 });
  } finally {
    terminar();
    await new Promise(setImmediate);
  }
});

test('al cambiar de servidor también se reserva el que se está apagando', async () => {
  const api = servicios();
  let terminar;
  const simular = api.vm;
  api.vm = (accion) => accion === 'prender' ? new Promise((resolve) => { terminar = resolve; }) : simular(accion);
  await api.prender('modeado', { apagarOtros: true });
  await new Promise(setImmediate);
  try {
    await assert.rejects(async () => vm.runInContext("reiniciar('vanilla')", api), { status: 409 });
  } finally {
    terminar();
    await new Promise(setImmediate);
  }
});

test('al prender se suma el mod de skins, salvo que ya haya otro', async () => {
  const probar = async (config, mods) => {
    const api = servicios();
    const guardadas = [];
    api.vm = async (accion, datos) => {
      if (accion === 'estado') return { servidores: [{ id: 'modeado', config: { minecraft: '1.20.1', ...config }, estado: 'apagado' }, { id: 'vanilla', estado: 'apagado' }] };
      if (accion === 'mods') return mods;
      if (accion === 'guardar_config') guardadas.push(datos.config.skinsMod);
      return true;
    };
    api.versionSkins = async () => ({ skinsMod: 'a', skinsArchivo: 'a.jar' });
    api.armarCompose = () => ({});
    await api.prender('modeado');
    await new Promise(setImmediate);
    return guardadas;
  };
  const jar = (archivo) => ({ id: 'skinrestorer', archivo, activo: true });
  const puesto = { skinsMod: 'a', skinsArchivo: 'a.jar' };
  assert.deepEqual(await probar({}, []), ['a']);
  assert.deepEqual(await probar({}, [jar('mio.jar')]), []);
  assert.deepEqual(await probar(puesto, [jar('a.jar')]), []);
  assert.deepEqual(await probar(puesto, [jar('a.jar'), jar('mio.jar')]), [null]);
});
