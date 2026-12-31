import { enviar, pedir } from './api.js';
import { avisar, h } from './dom.js';

// [nombre desde la 1.21.11, nombre anterior, texto, ayuda]. Con "!" la regla vieja decía lo contrario.
const GRUPOS = {
  Jugadores: [
    ['keep_inventory', 'keepInventory', 'Conservar el inventario y la experiencia al morir'],
    ['pvp', 'pvp', 'Los jugadores se pueden pegar entre sí (PvP)'],
    ['natural_health_regeneration', 'naturalRegeneration', 'Recuperar vida al tener la comida llena'],
    ['immediate_respawn', 'doImmediateRespawn', 'Reaparecer sin la pantalla de muerte'],
    ['fall_damage', 'fallDamage', 'Daño por caída'],
    ['fire_damage', 'fireDamage', 'Daño por fuego y lava'],
    ['drowning_damage', 'drowningDamage', 'Daño por ahogarse'],
    ['freeze_damage', 'freezeDamage', 'Daño por congelarse'],
    ['player_movement_check', '!disablePlayerMovementCheck', 'Devolver a su lugar al que se mueve demasiado rápido', 'Sacalo si con lag los jugadores vuelven para atrás.'],
    ['elytra_movement_check', '!disableElytraMovementCheck', 'Devolver también al que va demasiado rápido con élitros'],
    ['ender_pearls_vanish_on_death', 'enderPearlsVanishOnDeath', 'Las perlas de Ender lanzadas desaparecen al morir'],
    ['limited_crafting', 'doLimitedCrafting', 'Fabricar solo recetas ya descubiertas'],
    ['locator_bar', 'locatorBar', 'Barra que muestra dónde están los demás'],
    ['allow_entering_nether_using_portals', 'allowEnteringNetherUsingPortals', 'Se puede entrar al Nether'],
    ['respawn_radius', 'spawnRadius', 'Radio donde aparecen los jugadores nuevos', 'En bloques, alrededor del punto de inicio.'],
    ['players_nether_portal_default_delay', 'playersNetherPortalDefaultDelay', 'Espera en el portal del Nether', 'En ticks: 20 son un segundo.'],
    ['players_nether_portal_creative_delay', 'playersNetherPortalCreativeDelay', 'Espera en el portal en creativo', 'En ticks.'],
    ['reduced_debug_info', 'reducedDebugInfo', 'Esconder las coordenadas en F3'],
  ],
  Criaturas: [
    ['spawn_mobs', 'doMobSpawning', 'Aparecen criaturas'],
    ['spawn_monsters', 'spawnMonsters', 'Aparecen monstruos'],
    ['mob_griefing', 'mobGriefing', 'Las criaturas pueden romper y agarrar bloques', 'Creepers, Endermans, y también aldeanos que cosechan.'],
    ['spawn_phantoms', 'doInsomnia', 'Aparecen phantoms si no se duerme'],
    ['raids', '!disableRaids', 'Invasiones a las aldeas'],
    ['spawn_patrols', 'doPatrolSpawning', 'Patrullas de saqueadores'],
    ['spawn_wandering_traders', 'doTraderSpawning', 'Vendedores ambulantes'],
    ['spawn_wardens', 'doWardenSpawning', 'Aparecen Wardens'],
    ['spawner_blocks_work', 'spawnerBlocksEnabled', 'Funcionan los generadores de monstruos'],
    ['universal_anger', 'universalAnger', 'Las criaturas neutrales enojadas atacan a cualquiera'],
    ['forgive_dead_players', 'forgiveDeadPlayers', 'Se calman cuando muere el que las enojó'],
    ['max_entity_cramming', 'maxEntityCramming', 'Criaturas amontonadas antes de lastimarse', 'En un mismo bloque. Con 0 no hay límite.'],
  ],
  Mundo: [
    ['advance_time', 'doDaylightCycle', 'Pasan el día y la noche'],
    ['advance_weather', 'doWeatherCycle', 'Cambia el clima'],
    ['fire_spread_radius_around_player', '', 'Distancia a la que se propaga el fuego', 'En bloques desde un jugador. Con 0 no se propaga y con -1 no hay límite.'],
    ['', 'doFireTick', 'El fuego se propaga'],
    ['tnt_explodes', 'tntExplodes', 'Explota la TNT'],
    ['random_tick_speed', 'randomTickSpeed', 'Velocidad de crecimiento de las plantas', 'Lo normal es 3. Muy alta, traba el servidor.'],
    ['spread_vines', 'doVinesSpread', 'Crecen las enredaderas'],
    ['water_source_conversion', 'waterSourceConversion', 'El agua forma fuentes infinitas'],
    ['lava_source_conversion', 'lavaSourceConversion', 'La lava forma fuentes infinitas'],
    ['max_snow_accumulation_height', 'snowAccumulationHeight', 'Capas de nieve que se acumulan'],
    ['projectiles_can_break_blocks', 'projectilesCanBreakBlocks', 'Los proyectiles rompen bloques frágiles'],
    ['global_sound_events', 'globalSoundEvents', 'Los sonidos de jefes y portales se oyen en todo el mundo'],
    ['spectators_generate_chunks', 'spectatorsGenerateChunks', 'Los espectadores generan terreno'],
  ],
  'Objetos que caen': [
    ['mob_drops', 'doMobLoot', 'Las criaturas sueltan objetos'],
    ['block_drops', 'doTileDrops', 'Los bloques sueltan objetos al romperse'],
    ['entity_drops', 'doEntityDrops', 'Los barcos, vagonetas y marcos sueltan objetos'],
    ['block_explosion_drop_decay', 'blockExplosionDropDecay', 'Se pierden objetos si explota una cama o un nexo'],
    ['mob_explosion_drop_decay', 'mobExplosionDropDecay', 'Se pierden objetos si explota un creeper'],
    ['tnt_explosion_drop_decay', 'tntExplosionDropDecay', 'Se pierden objetos si explota la TNT'],
  ],
  'Chat y comandos': [
    ['show_death_messages', 'showDeathMessages', 'Avisar en el chat las muertes'],
    ['show_advancement_messages', 'announceAdvancements', 'Avisar en el chat los logros'],
    ['send_command_feedback', 'sendCommandFeedback', 'Mostrar el resultado de los comandos'],
    ['log_admin_commands', 'logAdminCommands', 'Anotar en la consola los comandos de los operadores'],
    ['command_blocks_work', 'commandBlocksEnabled', 'Funcionan los bloques de comandos'],
    ['command_block_output', 'commandBlockOutput', 'Los bloques de comandos escriben en el chat'],
    ['max_command_sequence_length', 'maxCommandChainLength', 'Comandos seguidos como máximo'],
    ['max_command_forks', 'maxCommandForkCount', 'Ramas de un comando como máximo'],
    ['max_block_modifications', 'commandModificationBlockLimit', 'Bloques que cambia un comando como máximo'],
  ],
};
const DORMIR = ['players_sleeping_percentage', 'playersSleepingPercentage'];

const campo = (nombre, control, ayuda) =>
  h('label', { className: 'campo' }, h('span', {}, nombre), control, ayuda && h('span', { className: 'suave chico' }, ayuda));
const tilde = (control, nombre, ayuda) =>
  h('label', { className: 'tilde' }, control, h('span', {}, nombre, ayuda && h('span', { className: 'suave chico' }, ` ${ayuda}`)));
const numero = (valor, min, max, resto) => h('input', { type: 'number', value: valor, min, max, required: true, ...resto });

/** Reglas del juego, que cambian en el momento, y opciones del servidor, que piden reiniciar. */
export function vistaReglas(s, { prendido, refrescar }) {
  const ruta = `/servidores/${s.id}/reglas`;
  const reglas = h('div', { className: 'reglas' }, h('p', { className: 'suave' }, 'Leyendo las reglas'));
  let datos = null;

  async function guardar(cambio, aviso) {
    reglas.inert = true;
    try {
      datos = await pedir(ruta, { metodo: 'PUT', datos: cambio });
      if (datos.fallaron.length) avisar(`Minecraft no aceptó ese valor para ${datos.fallaron.join(', ')}.`, true);
      else avisar(aviso);
    } catch (err) {
      avisar(err.message, true);
    }
    reglas.inert = false;
    dibujar();
  }

  function control(nombre, texto, ayuda, alReves) {
    const valor = datos.reglas[nombre];
    if (valor === 'true' || valor === 'false') {
      const cambiar = (e) => guardar({ cambios: { [nombre]: String(e.target.checked !== alReves) } }, 'Regla cambiada.');
      return tilde(h('input', { type: 'checkbox', checked: (valor === 'true') !== alReves, onchange: cambiar }), texto, ayuda);
    }
    const entrada = numero(valor, -1, 2147483647, {
      step: 1,
      onchange: () => entrada.reportValidity() && guardar({ cambios: { [nombre]: entrada.value } }, 'Regla cambiada.'),
    });
    return campo(texto, entrada, ayuda);
  }

  function dormir() {
    const porcentaje = datos.reglas[DORMIR.find((n) => n in datos.reglas)];
    if (porcentaje === undefined) return null;
    const actual = datos.dormir ?? { tipo: 'porcentaje', cuantos: Number(porcentaje) };
    const tipo = h('select', { onchange: () => mostrar() },
      [['mitad', 'La mitad, redondeado para abajo'], ['fija', 'Una cantidad fija'], ['porcentaje', 'Un porcentaje']]
        .map(([v, t]) => h('option', { value: v, selected: v === actual.tipo }, t)));
    const cuantos = numero(actual.cuantos ?? 3, 1, 100);
    const nombre = h('span', {}, '');
    const cantidad = h('label', { className: 'campo' }, nombre, cuantos);
    const ayuda = h('p', { className: 'suave chico' });
    function mostrar() {
      cantidad.hidden = tipo.value === 'mitad';
      nombre.textContent = tipo.value === 'fija' ? 'Jugadores' : 'Porcentaje';
      ayuda.textContent = {
        mitad: 'Con 5 jugadores alcanza con 2, y con 3 alcanza con 1.',
        fija: 'Si hay menos jugadores que esa cantidad, tienen que dormir todos.',
        porcentaje: 'Minecraft redondea para arriba. Con 100 tienen que dormir todos.',
      }[tipo.value];
    }
    mostrar();
    return h('form', {
      className: 'grupo',
      onsubmit: (e) => {
        e.preventDefault();
        guardar({ dormir: { tipo: tipo.value, cuantos: Number(cuantos.value) } }, 'Listo: ya cambió cuántos tienen que dormir.');
      },
    },
    h('h2', {}, 'Dormir'),
    h('p', { className: 'suave' }, 'Cuántos tienen que estar en la cama para que se haga de día. Se cuentan los que están en el mundo normal, no los del Nether o el End.'),
    h('div', { className: 'campos' }, campo('Tienen que dormir', tipo), cantidad),
    ayuda,
    h('div', {}, h('button', { className: 'boton principal' }, 'Aplicar')));
  }

  function limpieza() {
    const actual = datos.limpieza;
    const activo = h('input', { type: 'checkbox', checked: Boolean(actual) });
    const horas = numero(actual?.horas ?? 12, 1, 168);
    const ahora = h('button', {
      type: 'button', className: 'boton', onclick: async () => {
        try {
          await enviar(`/servidores/${s.id}/comando`, { comando: 'function limpieza:adelantar' });
          avisar('Avisado en el chat: se borran en 15 segundos.');
        } catch (err) {
          avisar(err.message, true);
        }
      },
    }, 'Limpiar ahora');
    return h('form', {
      className: 'grupo',
      onsubmit: (e) => {
        e.preventDefault();
        guardar({ limpieza: { activo: activo.checked, horas: Number(horas.value) } }, activo.checked ? 'Limpieza activada.' : 'Limpieza desactivada.');
      },
    },
    h('h2', {}, 'Ítems del piso'),
    tilde(activo, 'Borrarlos cada tantas horas', 'Avisa en el chat 5, 3, 2 y 1 minutos antes, y a los 30 y 10 segundos.'),
    h('div', { className: 'campos' }, campo('Horas', horas, 'De servidor prendido. Los jugadores usan /posponer para sumar 5 minutos y /limpiar para borrarlos en 15 segundos.')),
    s.tipo === 'forge' && h('p', { className: 'suave chico' }, 'En este servidor se escriben /trigger posponer y /trigger limpiar.'),
    h('div', { className: 'fila' }, h('button', { className: 'boton principal' }, 'Aplicar'), actual && ahora));
  }

  function teletransporte() {
    if (s.tipo === 'forge') return null;
    const opcion = (clave, si, no) => h('input', {
      type: 'checkbox', checked: Boolean(datos[clave]),
      onchange: (e) => guardar({ [clave]: { activo: e.target.checked } }, e.target.checked ? si : no),
    });
    return h('section', { className: 'grupo' }, h('h2', {}, 'Teletransportarse sin ser operador'),
      h('div', { className: 'tildes' },
        tilde(opcion('tpa', 'Ya se puede usar /tpa.', 'Se desactivó /tpa.'),
          'Ir con otro jugador, si acepta', 'Lo piden con /tpa y el nombre. El otro acepta con /tpaceptar o tocando el aviso.'),
        tilde(opcion('waypoints', 'Ya se puede ir a los waypoints.', 'Se desactivó ir a los waypoints.'),
          'Ir a los waypoints de Xaero', 'A los de la dimensión donde están. También a cualquier coordenada, con /ir x y z. Nadie puede mover a otro jugador.')),
      !datos.comandosPropios && h('p', { className: 'suave chico' }, 'Falta reiniciar el servidor para que se instale el mod que agrega el comando.'));
  }

  function dibujar() {
    if (!datos) return;
    const usadas = new Set(DORMIR);
    const grupo = (titulo, controles) => {
      const tildes = controles.filter((c) => c.className === 'tilde');
      const campos = controles.filter((c) => c.className === 'campo');
      return controles.length > 0 && h('section', { className: 'grupo' }, h('h2', {}, titulo),
        tildes.length > 0 && h('div', { className: 'tildes' }, tildes), campos.length > 0 && h('div', { className: 'campos' }, campos));
    };
    const conocidos = Object.entries(GRUPOS).map(([titulo, lista]) => grupo(titulo, lista.map(([nueva, vieja, texto, ayuda]) => {
      const alReves = vieja.startsWith('!');
      const anterior = vieja.replace('!', '');
      const nombre = [nueva, anterior].find((n) => n && n in datos.reglas);
      if (!nombre) return null;
      usadas.add(nombre);
      return control(nombre, texto, ayuda, alReves && nombre === anterior);
    }).filter(Boolean)));
    const otras = Object.keys(datos.reglas).filter((n) => !usadas.has(n)).sort();
    reglas.replaceChildren(...[dormir(), limpieza(), teletransporte(), ...conocidos, grupo('De los mods', otras.map((n) => control(n, n, '', false)))].filter(Boolean));
  }

  async function cargar() {
    if (!prendido()) {
      reglas.replaceChildren(h('p', { className: 'nota' }, 'Prendé el servidor para ver y cambiar las reglas del juego.'));
      return;
    }
    try {
      datos = await pedir(ruta);
      dibujar();
    } catch (err) {
      reglas.replaceChildren(h('p', { className: 'nota' }, err.message));
    }
  }

  const horarios = h('div', { className: 'horarios' }, h('p', { className: 'suave' }, 'Leyendo los horarios'));
  const agregar = h('button', { type: 'button', className: 'boton', disabled: true, onclick: () => sumarHorario('') }, 'Agregar horario');
  const guardarHorarios = h('button', { className: 'boton principal', disabled: true }, 'Guardar');
  const actualizarHorarios = () => { agregar.disabled = horarios.childElementCount >= 6; };

  function sumarHorario(valor) {
    const fila = h('div', { className: 'fila' },
      h('input', { type: 'time', value: valor, required: true, 'aria-label': 'Hora del reinicio' }),
      h('button', {
        type: 'button', className: 'boton menor', onclick: () => {
          fila.remove();
          actualizarHorarios();
        },
      }, 'Quitar'));
    horarios.append(fila);
    actualizarHorarios();
  }

  function mostrarHorarios({ horas }) {
    horarios.replaceChildren();
    horas.forEach(sumarHorario);
    actualizarHorarios();
    guardarHorarios.disabled = false;
  }

  const reinicios = h('form', {
    className: 'grupo',
    onsubmit: async (ev) => {
      ev.preventDefault();
      guardarHorarios.disabled = true;
      try {
        const r = await pedir(`/servidores/${s.id}/reinicios`, { metodo: 'PUT', datos: { horas: [...horarios.querySelectorAll('input')].map((i) => i.value) } });
        mostrarHorarios(r);
        avisar(r.horas.length ? `Se reinicia todos los días a las ${r.horas.join(', ')}.` : 'Reinicios automáticos desactivados.');
      } catch (err) {
        avisar(err.message, true);
        guardarHorarios.disabled = false;
      }
    },
  },
  h('h2', {}, 'Reinicios automáticos'),
  h('p', { className: 'suave' }, 'Todos los días a esa hora de Argentina, aunque el gestor esté cerrado. Avisa en el chat 5 minutos, 1 minuto, 30 y 10 segundos antes. Si está apagado, no lo prende.'),
  horarios,
  h('div', { className: 'fila' }, guardarHorarios, agregar));
  if (s.config) {
    pedir(`/servidores/${s.id}/reinicios`).then(mostrarHorarios, (err) => horarios.replaceChildren(h('p', { className: 'nota' }, err.message)));
  } else horarios.replaceChildren(h('p', { className: 'suave' }, 'Primero elegí la versión en Ajustes.'));

  const o = s.opciones;
  const marca = (valor) => h('input', { type: 'checkbox', checked: valor });
  const e = {
    vuelo: marca(o.vuelo),
    forzarModo: marca(o.forzarModo),
    proteccion: numero(o.proteccion, 0, 100),
    inactividad: numero(o.inactividad, 0, 1440),
    simulacion: numero(o.simulacion, 3, 32),
    alcance: numero(o.alcance, 10, 500),
  };
  const servidor = h('form', {
    className: 'grupo',
    onsubmit: async (ev) => {
      ev.preventDefault();
      const opciones = Object.fromEntries(Object.entries(e).map(([k, c]) => [k, c.type === 'checkbox' ? c.checked : Number(c.value)]));
      try {
        const r = await pedir(`/servidores/${s.id}/opciones`, { metodo: 'PUT', datos: opciones });
        avisar(r.reiniciar ? 'Guardado. Se aplica cuando reinicies el servidor.' : 'Guardado.');
      } catch (err) {
        avisar(err.message, true);
      }
    },
  },
  h('h2', {}, 'Servidor'),
  h('p', { className: 'suave' }, 'Se aplican al reiniciar. La dificultad, el modo de juego y la distancia de visión están en Ajustes.'),
  h('div', { className: 'tildes' },
    tilde(e.vuelo, 'No expulsar a los que parecen estar volando', 'Minecraft a veces se confunde con el lag, los barcos o los mods.'),
    tilde(e.forzarModo, 'Volver al modo de juego de Ajustes cada vez que entran')),
  h('div', { className: 'campos' },
    campo('Protección del spawn', e.proteccion, 'En bloques. Con 0, todos pueden construir ahí.'),
    campo('Expulsar por inactividad', e.inactividad, 'En minutos. Con 0 no se expulsa a nadie.'),
    campo('Distancia de simulación', e.simulacion, 'En chunks: hasta dónde se mueven las criaturas y crecen las plantas. Más alta, más trabajo para la VM.'),
    campo('Distancia a la que se ven las criaturas (%)', e.alcance, 'Lo normal es 100.')),
  h('div', {}, h('button', { className: 'boton principal', disabled: !s.config }, 'Guardar')));

  cargar();
  return {
    el: [
      h('div', { className: 'cabecera' },
        h('p', { className: 'suave' }, 'Las reglas cambian en el momento y quedan guardadas en el mundo: en un mundo nuevo vuelven a las de siempre.'),
        h('button', { type: 'button', className: 'boton menor', onclick: refrescar }, 'Actualizar')),
      reglas, reinicios, servidor,
    ],
  };
}
