import { PUERTOS } from '../config.js';
import { AppError } from '../errores.js';

const DIFICULTADES = ['peaceful', 'easy', 'normal', 'hard'];
const MODOS = ['survival', 'creative', 'adventure'];
// Los códigos de color de Minecraft; vacío es el blanco grisáceo de siempre.
const COLORES = ['', 'f', 'e', '6', 'c', 'd', '5', 'b', '9', 'a', '2'];

export const OPCIONES_INICIALES = {
  motd: 'Servidor de Minecraft',
  descripcion: '',
  color: '',
  negrita: false,
  ocultarNombres: false,
  dificultad: 'normal',
  modo: 'survival',
  vision: 10,
  semilla: '',
  pvp: true,
  soloLista: false,
  cuentasOriginales: true,
  vuelo: true,
  forzarModo: false,
  proteccion: 0,
  inactividad: 0,
  simulacion: 10,
  alcance: 100,
};

function entero(valor, min, max, nombre) {
  const n = Number(valor);
  if (!Number.isInteger(n) || n < min || n > max) throw new AppError(`${nombre} tiene que estar entre ${min} y ${max}.`);
  return n;
}

function uno(valor, lista, nombre) {
  if (!lista.includes(valor)) throw new AppError(`${nombre} no es válido.`);
  return valor;
}

const texto = (valor, max) => String(valor ?? '').replace(/[\r\n\0]/g, ' ').trim().slice(0, max);

export function validarOpciones(o) {
  return {
    motd: texto(o.motd, 120),
    descripcion: texto(o.descripcion, 120),
    color: uno(o.color, COLORES, 'El color'),
    negrita: Boolean(o.negrita),
    ocultarNombres: Boolean(o.ocultarNombres),
    dificultad: uno(o.dificultad, DIFICULTADES, 'La dificultad'),
    modo: uno(o.modo, MODOS, 'El modo de juego'),
    vision: entero(o.vision, 3, 32, 'La distancia de visión'),
    semilla: texto(o.semilla, 60),
    pvp: Boolean(o.pvp),
    soloLista: Boolean(o.soloLista),
    cuentasOriginales: Boolean(o.cuentasOriginales),
    vuelo: Boolean(o.vuelo),
    forzarModo: Boolean(o.forzarModo),
    proteccion: entero(o.proteccion, 0, 100, 'La protección del spawn'),
    inactividad: entero(o.inactividad, 0, 1440, 'La espera por inactividad'),
    simulacion: entero(o.simulacion, 3, 32, 'La distancia de simulación'),
    alcance: entero(o.alcance, 10, 500, 'La distancia a la que se ven las criaturas'),
  };
}

export const armarMotd = (o) =>
  `${o.color ? `§${o.color}` : ''}${o.negrita ? '§l' : ''}${o.motd}${o.descripcion ? `\n§r${o.descripcion}` : ''}`;

export const validarMemoria = (valor) => entero(valor, 1, 10, 'La memoria');

/** Arma el compose de un servidor. Docker Compose acepta JSON, así no hay que escapar YAML. */
export function armarCompose(servidor, config, eula) {
  if (!eula) throw new AppError('Falta aceptar el EULA de Minecraft: poné EULA_ACEPTADO=true en el .env.');
  const o = config.opciones;
  const { java, bedrock } = PUERTOS;
  // Fabric carga los mods del servidor y deja entrar a cualquiera con el Minecraft común.
  const fabric = config.crossplay || (servidor.tipo === 'vanilla' && Boolean(config.skinsMod || config.recetas || config.comandosMod || config.inventariosMod));
  // Al prender se bajan solos los más nuevos, porque Bedrock se actualiza en cada dispositivo sin preguntar.
  const proyectos = [
    ...(fabric ? ['fabric-api'] : []),
    ...(config.crossplay ? ['geyser', 'floodgate'] : []),
    ...(config.skinsMod ? [`skinrestorer:${config.skinsMod}`] : []),
    ...(config.recetas?.proyectos ?? []),
    ...(config.comandosMod?.proyectos ?? []),
    ...(config.inventariosMod?.proyectos ?? []),
  ];
  const env = {
    EULA: 'TRUE',
    TYPE: fabric ? 'FABRIC' : servidor.tipo.toUpperCase(),
    VERSION: config.minecraft,
    ...(servidor.tipo === 'forge' && { FORGE_VERSION: config.forge }),
    ...(proyectos.length && { MODRINTH_PROJECTS: proyectos.join(','), MODRINTH_PROJECTS_DEFAULT_VERSION_TYPE: 'beta' }),
    ...(config.crossplay && { ENFORCE_SECURE_PROFILE: 'false' }),
    MEMORY: `${config.memoria}G`,
    USE_AIKAR_FLAGS: 'true',
    TZ: 'America/Argentina/Buenos_Aires',
    MOTD: armarMotd(o),
    HIDE_ONLINE_PLAYERS: String(Boolean(o.ocultarNombres)),
    DIFFICULTY: o.dificultad,
    MODE: o.modo,
    MAX_PLAYERS: '1000',
    VIEW_DISTANCE: String(o.vision),
    SEED: o.semilla,
    PVP: String(o.pvp),
    ONLINE_MODE: String(o.cuentasOriginales),
    // Alcanza para los comandos del juego, pero no para apagar, expulsar ni darle permiso a otro.
    OP_PERMISSION_LEVEL: '2',
    // Con algún operador, Minecraft no deja construir cerca del spawn a los demás.
    SPAWN_PROTECTION: String(o.proteccion),
    ALLOW_FLIGHT: String(o.vuelo),
    FORCE_GAMEMODE: String(o.forzarModo),
    PLAYER_IDLE_TIMEOUT: String(o.inactividad),
    SIMULATION_DISTANCE: String(o.simulacion),
    ENTITY_BROADCAST_RANGE_PERCENTAGE: String(o.alcance),
    ENABLE_WHITELIST: String(o.soloLista),
    ENFORCE_WHITELIST: String(o.soloLista),
  };
  // Compose interpreta "$": duplicado queda literal.
  for (const clave of Object.keys(env)) env[clave] = env[clave].replaceAll('$', '$$$$');
  return {
    services: {
      mc: {
        image: `itzg/minecraft-server:java${config.java}`,
        container_name: `mc-${servidor.id}`,
        restart: 'unless-stopped',
        stop_grace_period: '120s',
        tty: true,
        stdin_open: true,
        // RCON queda sin publicar: se usa solo desde adentro del contenedor.
        ports: [`${java}:25565`, ...(config.crossplay ? [`${bedrock}:19132/udp`, `${bedrock}:19132/tcp`] : [])],
        environment: { ...env, UID: '${UID_VM}', GID: '${GID_VM}' },
        // La cuenta para consolas queda aparte: la comparten los dos servidores y no entra en los backups.
        volumes: ['./data:/data', ...(config.consolas ? ['../consolas:/data/config/Geyser-Fabric/extensions'] : [])],
        logging: { driver: 'json-file', options: { 'max-size': '10m', 'max-file': '3' } },
      },
    },
  };
}
