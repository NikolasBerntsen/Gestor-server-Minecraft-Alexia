import { AppError } from '../errores.js';
import { comparar } from './versiones.js';

const API = 'https://api.modrinth.com/v2';
// Los pone el servidor crossplay por su cuenta: no se instalan ni se tocan a mano.
export const DEL_CROSSPLAY = ['fabric-api', 'geyser', 'floodgate', 'skinrestorer'];
// También los pone el gestor; a diferencia de los otros, alguien pudo haberlos cargado antes a mano.
const PUESTOS = [...DEL_CROSSPLAY, 'jei', 'mezzconfig', 'melius-commands', 'invview'];
const FABRIC_API = 'P7dR8mSH';
// Entornos en los que alcanza con tener el mod en el servidor, que es lo que necesita Bedrock.
const ALCANZA_SERVIDOR = ['server_only', 'server_only_client_optional', 'dedicated_server_only', 'client_or_server', 'client_or_server_prefers_both'];
const PIDE_CLIENTE = ['client_and_server', 'client_only', 'client_only_server_optional', 'singleplayer_only'];

async function pedir(ruta, cuerpo) {
  let r;
  try {
    r = await fetch(`${API}${ruta}`, {
      method: cuerpo ? 'POST' : 'GET',
      headers: { 'User-Agent': 'gestor-minecraft', ...(cuerpo && { 'Content-Type': 'application/json' }) },
      body: cuerpo && JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new AppError('No pude consultar Modrinth. Fijate si tenés internet y probá de nuevo.', 502);
  }
  if (r.status === 404) return null;
  if (!r.ok) throw new AppError(`Modrinth respondió con un error (${r.status}). Probá en un rato.`, 502);
  return r.json();
}

const filtro = (minecraft) =>
  new URLSearchParams({ loaders: '["fabric"]', game_versions: JSON.stringify([minecraft]), include_changelog: 'false' });

/** 'si', 'no' o 'duda' según si un jugador de Bedrock puede entrar con ese mod en el servidor. */
export function sirveEnBedrock(entorno) {
  if (ALCANZA_SERVIDOR.includes(entorno)) return 'si';
  return PIDE_CLIENTE.includes(entorno) ? 'no' : 'duda';
}

/** Versiones de Minecraft que acepta el Geyser actual: con otras, Bedrock no puede entrar. */
export async function versionesCrossplay() {
  const lista = await pedir('/project/geyser/version?loaders=%5B%22fabric%22%5D&include_changelog=false');
  if (!lista?.length) throw new AppError('No encontré qué versiones acepta el crossplay.', 502);
  return lista[0].game_versions;
}

/** SkinRestorer para esa versión: { skinsMod, skinsArchivo }, en null si no existe. */
export async function versionSkins(minecraft, cargador) {
  const lista = (await pedir(`/project/skinrestorer/version?loaders=%5B%22${cargador}%22%5D&include_changelog=false`)) ?? [];
  // Desde la 26, el tercer número son solo arreglos: la de la 26.4 anda en la 26.4.1.
  const base = /^\d{2}\.\d+\.\d+$/.test(minecraft) ? minecraft.replace(/\.\d+$/, '') : minecraft;
  const de = (v) => lista.find((x) => x.game_versions.includes(v) && x.version_type === 'release');
  const v = de(minecraft) ?? de(base);
  return { skinsMod: v?.id ?? null, skinsArchivo: v ? archivoDe(v).destino : null };
}

/** Busca los archivos por su huella: { sha1: { proyecto, bedrock } }. */
export async function identificar(huellas) {
  if (!huellas.length) return {};
  const r = await pedir('/version_files', { hashes: huellas, algorithm: 'sha1' });
  return Object.fromEntries(Object.entries(r ?? {}).map(([h, v]) => [h, { proyecto: v.project_id, bedrock: sirveEnBedrock(v.environment) }]));
}

export async function buscarMods(texto, minecraft) {
  const facetas = [['project_type:mod'], ['categories:fabric'], [`versions:${minecraft}`], ['categories!=library'],
    ['client_side:optional', 'client_side:unsupported'], ['server_side:required', 'server_side:optional']];
  const r = await pedir(`/search?${new URLSearchParams({ query: String(texto ?? '').slice(0, 80), limit: '20', index: texto ? 'relevance' : 'downloads', facets: JSON.stringify(facetas) })}`);
  return r.hits
    .filter((x) => !PUESTOS.includes(x.slug))
    .map((x) => ({ id: x.project_id, slug: x.slug, titulo: x.title, detalle: x.description, descargas: x.downloads }));
}

export function elegirVersion(versiones) {
  const sirven = (versiones ?? []).filter((v) => sirveEnBedrock(v.environment) !== 'no');
  return sirven.find((v) => v.version_type === 'release') ?? sirven[0] ?? null;
}

const versionPara = async (proyecto, minecraft) =>
  elegirVersion(await pedir(`/project/${encodeURIComponent(proyecto)}/version?${filtro(minecraft)}`));

function archivoDe(version) {
  const f = version.files.find((x) => x.primary) ?? version.files[0];
  return { destino: f.filename, url: f.url, sha512: f.hashes.sha512 };
}

/**
 * JEI para el servidor y lo que necesita, o null si no hay. Desde la 1.21.2 el servidor no manda las recetas
 * a los jugadores, y JEI solo las recibe si también está del otro lado.
 */
export async function modsRecetas(minecraft) {
  if (comparar(minecraft, '1.21.2') < 0) return null;
  const jei = await versionPara('jei', minecraft);
  if (!jei) return null;
  const pide = jei.dependencies.filter((d) => d.dependency_type === 'required' && d.project_id !== FABRIC_API);
  const versiones = [jei, ...await Promise.all(pide.map((d) => versionPara(d.project_id, minecraft)))];
  if (versiones.includes(null)) return null;
  return { proyectos: versiones.map((v) => `${v.project_id}:${v.id}`), archivos: versiones.map((v) => archivoDe(v).destino) };
}

const fijo = (v) => (v ? { proyectos: [`${v.project_id}:${v.id}`], archivos: [archivoDe(v).destino] } : null);

/** El mod que permite comandos propios sin ser operador, o null si no hay para esa versión. */
export async function modComandos(minecraft) {
  return fijo(await versionPara('melius-commands', minecraft));
}

/** InvView, para ver inventarios de jugadores conectados o no. Va solo en el servidor, aunque Modrinth lo marque distinto. */
export async function modInventarios(minecraft) {
  const versiones = await pedir(`/project/invview/version?${filtro(minecraft)}`);
  return fijo(versiones?.find((v) => v.version_type === 'release'));
}

/** Archivos de un mod y de los que necesita, sin repetir los que ya están. */
export async function conDependencias(proyectos, minecraft, yaEstan = []) {
  const vistos = new Set(yaEstan);
  for (const p of await pedir(`/projects?ids=${encodeURIComponent(JSON.stringify(PUESTOS))}`)) vistos.add(p.id);
  const archivos = new Map();
  let faltan = proyectos.filter((p) => !vistos.has(p));
  while (faltan.length) {
    const tanda = [...new Set(faltan)];
    tanda.forEach((p) => vistos.add(p));
    const versiones = await enTandas(tanda, (p) => versionPara(p, minecraft));
    versiones.forEach((v, i) => {
      if (!v) throw new AppError(`No hay una versión compatible con Bedrock y Minecraft ${minecraft} de un mod que hace falta (${tanda[i]}).`, 409);
      const archivo = archivoDe(v);
      const anterior = archivos.get(archivo.destino);
      if (anterior && anterior.sha512 !== archivo.sha512) {
        throw new AppError(`Dos mods distintos usan el nombre ${archivo.destino}. No se pueden instalar juntos.`, 409);
      }
      archivos.set(archivo.destino, archivo);
    });
    faltan = versiones.flatMap((v) => v.dependencies)
      .filter((d) => d.dependency_type === 'required' && d.project_id && !vistos.has(d.project_id))
      .map((d) => d.project_id);
  }
  return [...archivos.values()];
}

/** De una lista de proyectos, cuáles existen para el servidor crossplay. */
export async function equivalentes(proyectos, minecraft) {
  if (!proyectos.length) return [];
  const datos = (await pedir(`/projects?ids=${encodeURIComponent(JSON.stringify(proyectos))}`)) ?? [];
  const versiones = await enTandas(datos, (p) => (DEL_CROSSPLAY.includes(p.slug) ? null : versionPara(p.id, minecraft)));
  return datos.map((p, i) => ({ id: p.id, titulo: p.title, sirve: Boolean(versiones[i]) }));
}

async function enTandas(lista, trabajo, ancho = 6) {
  const r = [];
  for (let i = 0; i < lista.length; i += ancho) r.push(...await Promise.all(lista.slice(i, i + ancho).map(trabajo)));
  return r;
}
