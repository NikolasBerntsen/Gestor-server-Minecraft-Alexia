import crypto from 'node:crypto';
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { CONFIG } from './config.js';
import { AppError } from './errores.js';
import { ejecutar, q, subir } from './ssh.js';

const codigo = fs.readFileSync(new URL('./vm/ayudante.py', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const version = crypto.createHash('sha256').update(codigo).digest('hex').slice(0, 12);
const ruta = () => `${CONFIG.carpetaVm}/.gestor/ayudante-${version}.py`;
let instalacion = null;

async function instalar() {
  const { salida } = await ejecutar(
    `mkdir -p ${q(`${CONFIG.carpetaVm}/.gestor`)} && { test -s ${q(ruta())} && echo esta || true; }`,
  );
  if (salida.includes('esta')) return;
  const parcial = `${ruta()}.${crypto.randomUUID()}`;
  await subir(Readable.from([codigo]), parcial);
  await ejecutar(`mv ${q(parcial)} ${q(ruta())}`);
}

/** Al cambiar de VM hay que volver a fijarse si el ayudante está. */
export const olvidarAyudante = () => {
  instalacion = null;
};

/** Llama a una función de ayudante.py en la VM y devuelve su resultado. */
export async function vm(accion, datos = {}, { timeout = 60000, avisar } = {}) {
  instalacion ??= instalar().catch((err) => {
    instalacion = null;
    throw err;
  });
  await instalacion;
  const args = Buffer.from(JSON.stringify(datos)).toString('base64');
  let resto = '';
  const alSalir = avisar && ((d) => {
    const lineas = (resto + d).split('\n');
    resto = lineas.pop();
    for (const l of lineas) if (l.startsWith('@P ')) avisar(JSON.parse(l.slice(3)));
  });
  const r = await ejecutar(`python3 ${q(ruta())} ${q(CONFIG.carpetaVm)} ${q(accion)} ${args}`, { timeout, alSalir });
  const lineas = r.salida.split('\n');
  const error = lineas.find((l) => l.startsWith('@E '));
  if (error) throw new AppError(JSON.parse(error.slice(3)), 409);
  const ok = lineas.find((l) => l.startsWith('@R '));
  if (ok) return JSON.parse(ok.slice(3));
  instalacion = null;
  throw new AppError(`Falló la VM: ${(r.error || r.salida).trim().split('\n').pop() || `código ${r.codigo}`}`, 502);
}
