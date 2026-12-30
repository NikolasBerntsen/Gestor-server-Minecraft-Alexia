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
    versionSkins: async () => ({ skinsMod: null, skinsArchivo: null }), modsRecetas: async () => null, modComandos: async () => null, modInventarios: async () => null,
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
  api.armarCompose = () => ({});
  api.vm = async (accion) => {
    if (accion === 'prender') return new Promise((resolve) => { terminar = resolve; });
    return accion === 'guardar_config' || simular(accion);
  };
  await api.prender('modeado', { apagarOtros: true });
  for (let i = 0; !terminar && i < 20; i++) await new Promise(setImmediate);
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
  assert.deepEqual(await probar({}, [jar('mio.jar')]), [null]);
  assert.deepEqual(await probar(puesto, [jar('a.jar')]), ['a']);
  assert.deepEqual(await probar(puesto, [jar('a.jar'), jar('mio.jar')]), [null]);
});

test('al prender se suma JEI con Fabric, sin cambiar el que ya está ni duplicar uno puesto a mano', async () => {
  const nueva = { proyectos: ['jei:n'], archivos: ['jei-n.jar'] };
  const vieja = { proyectos: ['jei:v'], archivos: ['jei-v.jar'] };
  const probar = async (id, recetas, mods = []) => {
    const api = servicios();
    api.SERVIDORES.crossplay = { tipo: 'fabric' };
    const guardadas = [];
    api.vm = async (accion, datos) => {
      if (accion === 'estado') return { servidores: [{ id, config: { minecraft: '26.4.1', skinsMod: 'a', skinsArchivo: 'a.jar', recetas }, estado: 'apagado' }] };
      if (accion === 'mods') return mods;
      if (accion === 'guardar_config') guardadas.push(datos.config.recetas);
      return true;
    };
    api.versionSkins = async () => ({ skinsMod: 'a', skinsArchivo: 'a.jar' });
    api.modsRecetas = async () => nueva;
    api.armarCompose = () => ({});
    await api.prender(id);
    await new Promise(setImmediate);
    return guardadas;
  };
  const jar = (archivo) => ({ id: 'jei', archivo, activo: true });
  assert.deepEqual(await probar('vanilla'), [nueva]);
  assert.deepEqual(await probar('vanilla', vieja), [vieja]);
  assert.deepEqual(await probar('crossplay', vieja, [jar('jei-v.jar')]), [vieja]);
  assert.deepEqual(await probar('crossplay', null, [jar('mio.jar')]), [null]);
  assert.deepEqual(await probar('modeado'), [null]);
});

test('los comandos solo aceptan nombres de jugador', async () => {
  const api = servicios();
  const recibidos = [];
  api.vm = async (accion, datos) => recibidos.push(datos.nombres);
  for (const nombres of [['a; stop'], ['a\nstop'], [''], 'Ana', [null]]) {
    assert.throws(() => api.guardarComandos('vanilla', { activo: true, nombres }), /no es válido/);
  }
  await api.guardarComandos('vanilla', { activo: true, nombres: ['Ana', '.Beto'] });
  assert.deepEqual(recibidos, [['Ana', '.Beto']]);
});

test('las reglas solo aceptan nombres y valores de Minecraft', async () => {
  const api = servicios();
  const recibidos = [];
  api.vm = async (accion, datos) => recibidos.push([accion, datos.cambios, datos.dormir]);
  for (const pedido of [
    { cambios: { 'pvp\nstop': 'true' } }, { cambios: { pvp: 'true\nstop' } }, { cambios: { pvp: true, x: 'no' } },
    { dormir: { tipo: 'otro' } }, { dormir: { tipo: 'fija', cuantos: 0 } }, { dormir: { tipo: 'porcentaje', cuantos: 101 } },
    { limpieza: { activo: true, horas: 0 } }, { limpieza: { activo: true, horas: '1' } },
  ]) assert.throws(() => api.guardarReglas('vanilla', pedido), /válida|entre 1 y 1/);
  await api.guardarReglas('vanilla', { cambios: { 'mod:regla': '-1' }, dormir: { tipo: 'mitad' } });
  assert.equal(JSON.stringify(recibidos), JSON.stringify([['reglas_guardar', { 'mod:regla': '-1' }, { tipo: 'mitad' }]]));
});

test('las opciones de Reglas y las de Ajustes no se pisan', async () => {
  const api = servicios();
  const guardadas = [];
  api.armarCompose = () => ({});
  api.vm = async (accion, datos) => {
    if (accion === 'estado') return { servidores: [{ id: 'vanilla', config: { minecraft: '26.4.1', memoria: 9, opciones: { motd: 'Hola', vuelo: false } }, estado: 'prendido' }] };
    guardadas.push(datos.config);
  };
  assert.equal((await api.guardarOpciones('vanilla', { proteccion: 5 })).reiniciar, true);
  assert.deepEqual([guardadas[0].memoria, guardadas[0].opciones.motd, guardadas[0].opciones.vuelo, guardadas[0].opciones.proteccion], [9, 'Hola', false, 5]);
  const config = await api.armarConfig('vanilla', { minecraft: '26.4.1', opciones: { motd: 'Chau' } }, { opciones: { vuelo: false } });
  assert.deepEqual([config.opciones.motd, config.opciones.vuelo], ['Chau', false]);
});

test('los reinicios aceptan solo horas válidas, ordenadas y sin repetir', async () => {
  const api = servicios();
  const recibidas = [];
  api.vm = async (accion, datos) => recibidas.push(datos.horas);
  for (const horas of [['24:00'], ['6:00'], ['06:00\n* * * * * x'], 'x', Array(7).fill('06:00')]) {
    assert.throws(() => api.guardarReinicios('vanilla', { horas }), /horarios válidos/);
  }
  await api.guardarReinicios('vanilla', { horas: ['18:00', '06:00', '18:00'] });
  assert.equal(JSON.stringify(recibidas), '[["06:00","18:00"]]');
});
