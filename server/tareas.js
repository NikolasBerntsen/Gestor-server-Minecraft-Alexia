import crypto from 'node:crypto';
import { AppError } from './errores.js';

const tareas = new Map();
const ocupados = new Map();

/** Corre algo largo de un servidor en segundo plano. Hay una sola tarea por servidor a la vez. */
export function lanzar(servidor, titulo, trabajo) {
  if (ocupados.has(servidor)) {
    throw new AppError(`Ese servidor está ocupado: ${ocupados.get(servidor).titulo.toLowerCase()}.`, 409);
  }
  const tarea = { id: crypto.randomUUID(), servidor, titulo, estado: 'corriendo', mensaje: 'Empezando', pct: null, resultado: null };
  tareas.set(tarea.id, tarea);
  ocupados.set(servidor, tarea);
  const avisar = ({ msg, pct = null }) => Object.assign(tarea, { mensaje: msg, pct });
  trabajo(avisar)
    .then((resultado) => Object.assign(tarea, { estado: 'lista', resultado: resultado ?? null }))
    .catch((err) => Object.assign(tarea, { estado: 'error', mensaje: err.message }))
    .finally(() => {
      ocupados.delete(servidor);
      setTimeout(() => tareas.delete(tarea.id), 10 * 60 * 1000).unref();
    });
  return { tarea: tarea.id };
}

export function verTarea(id) {
  const tarea = tareas.get(id);
  if (!tarea) throw new AppError('Esa tarea ya no existe.', 404);
  return tarea;
}

export const tareaDe = (servidor) => ocupados.get(servidor)?.id ?? null;
export const hayTareas = () => ocupados.size > 0;
