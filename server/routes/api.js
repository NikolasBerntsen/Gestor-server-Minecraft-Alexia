import express, { Router } from 'express';
import { SERVIDORES } from '../config.js';
import { guardarConexion, verConexion } from '../services/conexion.js';
import * as contenido from '../services/contenido.js';
import * as servidores from '../services/servidores.js';
import { listarForge, listarVersiones } from '../services/versiones.js';
import { seguir } from '../ssh.js';
import { verTarea } from '../tareas.js';

export const api = Router();

const responder = (accion) => async (req, res, next) => {
  try {
    res.json((await accion(req)) ?? { ok: true });
  } catch (err) {
    next(err);
  }
};
const descarga = (accion) => async (req, res, next) => {
  try {
    await accion(req, res);
  } catch (err) {
    if (res.headersSent) res.destroy();
    else next(err);
  }
};
const json = express.json({ limit: '1mb' });

api.get('/conexion', responder(() => verConexion()));
api.post('/conexion', json, responder((req) => guardarConexion(req.body)));
api.get('/estado', responder(() => servidores.verEstado()));
api.get('/tareas/:tarea', responder((req) => verTarea(req.params.tarea)));
api.get('/versiones/:tipo(vanilla|forge|fabric)', responder((req) => listarVersiones(req.params.tipo)));
api.get('/versiones/forge/:minecraft', responder((req) => listarForge(req.params.minecraft)));

// El cuerpo es el archivo en crudo: pasa por acá sin leerse entero en memoria.
api.post('/subidas', responder((req) => contenido.recibir(req.query.nombre, req.query.subida, req)));
api.delete('/subidas/:subida', responder((req) => contenido.descartar(req.params.subida)));

const s = '/servidores/:id';
api.put(`${s}/config`, json, responder((req) => servidores.configurar(req.params.id, req.body)));
api.get(`${s}/icono`, responder((req) => servidores.verIcono(req.params.id)));
api.put(`${s}/icono`, json, responder((req) => servidores.guardarIcono(req.params.id, req.body.png)));
api.post(`${s}/prender`, json, responder((req) => servidores.prender(req.params.id, req.body)));
api.post(`${s}/apagar`, responder((req) => servidores.apagar(req.params.id)));
api.post(`${s}/reiniciar`, responder((req) => servidores.reiniciar(req.params.id)));
api.post(`${s}/comando`, json, responder((req) => servidores.enviarComando(req.params.id, req.body.comando)));

api.get(`${s}/comandos`, responder((req) => servidores.verComandos(req.params.id)));
api.put(`${s}/comandos`, json, responder((req) => servidores.guardarComandos(req.params.id, req.body)));

api.get(`${s}/reglas`, responder((req) => servidores.verReglas(req.params.id)));
api.put(`${s}/reglas`, json, responder((req) => servidores.guardarReglas(req.params.id, req.body)));
api.get(`${s}/reinicios`, responder((req) => servidores.verReinicios(req.params.id)));
api.put(`${s}/reinicios`, json, responder((req) => servidores.guardarReinicios(req.params.id, req.body)));
api.put(`${s}/opciones`, json, responder((req) => servidores.guardarOpciones(req.params.id, req.body)));

api.get(`${s}/mods`, responder((req) => contenido.verMods(req.params.id)));
api.post(`${s}/mods`, json, responder((req) => contenido.agregarMods(req.params.id, req.body.subida)));
api.get(`${s}/mods/descargar`, descarga((req, res) => contenido.descargarMods(req.params.id, res)));
api.post(`${s}/mods/activar`, json, responder((req) => contenido.activarMods(req.params.id, req.body.archivos, req.body.activo)));
api.post(`${s}/mods/borrar`, json, responder((req) => contenido.borrarMods(req.params.id, req.body.archivos)));

api.get(`${s}/compatibles`, responder((req) => contenido.buscarCompatibles(req.params.id, req.query.texto)));
api.post(`${s}/compatibles`, json, responder((req) => contenido.instalarCompatibles(req.params.id, req.body.proyectos)));
api.get(`${s}/compatibles/java`, responder((req) => contenido.compararConJava(req.params.id)));

api.post(`${s}/modpack/analizar`, json, responder((req) => contenido.analizarPack(req.params.id, req.body.subida)));
api.post(`${s}/modpack`, json, responder((req) => contenido.aplicarPack(req.params.id, req.body)));

api.get(`${s}/jugadores`, responder((req) => contenido.verJugadores(req.params.id)));
api.post(`${s}/limpiar`, json, responder((req) => contenido.limpiar(req.params.id, req.body)));

api.get(`${s}/backups`, responder((req) => contenido.verBackups(req.params.id)));
api.post(`${s}/backups`, json, responder((req) => contenido.crearBackup(req.params.id, req.body)));
api.post(`${s}/backups/:archivo/restaurar`, responder((req) => contenido.restaurarBackup(req.params.id, req.params.archivo)));
api.delete(`${s}/backups/:archivo`, responder((req) => contenido.borrarBackup(req.params.id, req.params.archivo)));
api.get(`${s}/backups/:archivo`, descarga((req, res) => contenido.descargarBackup(req.params.id, req.params.archivo, res)));
api.post(`${s}/mundo`, json, responder((req) => contenido.importarMundo(req.params.id, req.body.subida)));

api.get(`${s}/consola`, async (req, res, next) => {
  try {
    const { id } = servidores.buscar(req.params.id);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    let cerrado = false;
    let cortar = null;
    res.on('close', () => {
      cerrado = true;
      cortar?.();
    });
    cortar = await seguir(
      `docker logs -f --tail 400 mc-${SERVIDORES[id].id} 2>&1`,
      (d) => {
        if (!cerrado) res.write(`data: ${JSON.stringify(d)}\n\n`);
      },
      () => {
        if (!cerrado) res.end('event: fin\ndata: {}\n\n');
      },
    );
    if (cerrado) cortar();
    else if (!res.headersSent) res.flushHeaders();
  } catch (err) {
    next(err);
  }
});
