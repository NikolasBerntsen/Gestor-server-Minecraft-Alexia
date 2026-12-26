import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const CONFIG = {
  ssh: {
    host: process.env.SSH_HOST,
    port: Number(process.env.SSH_PORT) || 22,
    username: process.env.SSH_USER || 'ubuntu',
    keyPath: process.env.SSH_KEY_PATH,
  },
  carpetaVm: process.env.CARPETA_VM || '/home/ubuntu/minecraft',
  puerto: Number(process.env.PORT) || 4488,
  eula: process.env.EULA_ACEPTADO === 'true',
};

// Comparten los puertos: hay uno solo prendido a la vez y todos entran siempre a la misma dirección.
export const PUERTOS = { java: 25565, bedrock: 19132 };

// "modeado" y "crossplay" se ven como un solo servidor con dos modos, cada uno con su mundo y sus mods.
export const SERVIDORES = {
  vanilla: { id: 'vanilla', grupo: 'vanilla', nombre: 'Vanilla', tipo: 'vanilla', memoria: 4 },
  modeado: { id: 'modeado', grupo: 'mods', nombre: 'Con mods', tipo: 'forge', memoria: 8 },
  crossplay: { id: 'crossplay', grupo: 'mods', nombre: 'Con mods (crossplay)', tipo: 'fabric', memoria: 6 },
};
