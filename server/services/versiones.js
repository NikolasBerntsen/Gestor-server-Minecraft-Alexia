import { AppError } from '../errores.js';
import { versionesCrossplay } from './modrinth.js';

const MOJANG = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const FORGE = 'https://files.minecraftforge.net/net/minecraftforge/forge';
const JAVAS = [8, 11, 16, 17, 21, 25];
// Antes de la 1.7.10 la imagen de Docker no sabe instalar Forge de forma confiable.
const FORGE_MINIMA = '1.7.10';

const cache = new Map();

async function traer(url) {
  const guardado = cache.get(url);
  if (guardado && Date.now() - guardado.cuando < 60 * 60 * 1000) return guardado.datos;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const datos = await r.json();
    cache.set(url, { datos, cuando: Date.now() });
    return datos;
  } catch (err) {
    if (guardado) return guardado.datos;
    throw new AppError(`No pude traer la lista de versiones (${err.message}). Fijate si tenés internet.`, 502);
  }
}

export function comparar(a, b) {
  const x = a.split(/[.-]/).map(Number);
  const y = b.split(/[.-]/).map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) {
    const dif = (x[i] || 0) - (y[i] || 0);
    if (dif) return dif;
  }
  return 0;
}

async function estables() {
  const { versions } = await traer(MOJANG);
  return versions.filter((v) => v.type === 'release');
}

export async function listarVersiones(tipo) {
  const todas = await estables();
  if (tipo === 'vanilla') return todas.map((v) => ({ id: v.id }));
  if (tipo === 'fabric') {
    const aceptadas = await versionesCrossplay();
    return todas.filter((v) => aceptadas.includes(v.id)).map((v) => ({ id: v.id }));
  }
  const { promos } = await traer(`${FORGE}/promotions_slim.json`);
  const builds = await traer(`${FORGE}/maven-metadata.json`);
  return todas
    .filter((v) => builds[v.id] && comparar(v.id, FORGE_MINIMA) >= 0)
    .map((v) => ({ id: v.id, recomendada: Boolean(promos[`${v.id}-recommended`]) }));
}

export async function listarForge(minecraft) {
  const { promos } = await traer(`${FORGE}/promotions_slim.json`);
  const builds = (await traer(`${FORGE}/maven-metadata.json`))[minecraft];
  if (!Array.isArray(builds) || !builds.length) throw new AppError(`Forge no tiene versión para Minecraft ${minecraft}.`);
  if (comparar(minecraft, FORGE_MINIMA) < 0) throw new AppError(`Para usar Forge elegí Minecraft ${FORGE_MINIMA} o posterior.`);
  return {
    recomendada: promos[`${minecraft}-recommended`] || null,
    ultima: promos[`${minecraft}-latest`] || null,
    todas: builds.map((b) => b.split('-')[1]).reverse(),
  };
}

/** La imagen de Docker cambia según el Java que pide cada versión de Minecraft. */
export function elegirJava(pedido) {
  return JAVAS.find((j) => j >= pedido) ?? JAVAS.at(-1);
}

export async function resolver(tipo, minecraft, forge, actual) {
  const version = (await estables()).find((v) => v.id === minecraft);
  if (!version) throw new AppError(`No existe la versión ${minecraft} de Minecraft.`);
  if (tipo === 'forge') {
    const { todas } = await listarForge(minecraft);
    if (!todas.includes(forge)) throw new AppError(`Forge ${forge} no existe para Minecraft ${minecraft}.`);
  }
  // La que ya está puesta se respeta aunque Geyser haya avanzado: cambiar los ajustes no obliga a actualizar.
  if (tipo === 'fabric' && minecraft !== actual) {
    const aceptadas = await versionesCrossplay();
    if (!aceptadas.includes(minecraft)) throw new AppError(`Bedrock no puede entrar a Minecraft ${minecraft}. Hoy el crossplay funciona con la ${aceptadas.join(' o la ')}.`, 409);
  }
  const detalle = await traer(version.url);
  return { java: elegirJava(detalle.javaVersion?.majorVersion ?? 8) };
}
