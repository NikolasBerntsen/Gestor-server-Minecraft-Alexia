import { enviar, pedir, subir } from './api.js';
import { elegirCompatibles, elegirDesdeJava } from './compatibles.js';
import { avisar, boton, h, preguntar, tamano, zona } from './dom.js';

const NOMBRES = { forge: 'Forge', fabric: 'Fabric', neoforge: 'NeoForge', roto: 'archivo dañado', desconocido: 'no es un mod' };
const PARA = { skinrestorer: 'para las skins', jei: 'para que JEI muestre las recetas', mezz_config: 'porque JEI lo necesita', 'melius-commands': 'para /tpa, /posponer y /limpiar', invview: 'para ver inventarios' };
const avance = () => h('p', { className: 'suave', role: 'status' });

export function vistaMods(s, { correr, prendido, actual }) {
  const crossplay = s.tipo === 'fabric';
  const propio = crossplay ? 'fabric' : 'forge';
  const lista = h('div', { className: 'rolada' }, h('p', { className: 'vacio' }, 'Leyendo los mods'));
  const estado = avance();
  const descargar = h('a', { className: 'boton', href: `/api/servidores/${s.id}/mods/descargar`, download: '', hidden: true }, 'Descargar mods');
  let mods = [];
  let filtro = '';

  async function cargar() {
    try {
      mods = await pedir(`/servidores/${s.id}/mods`);
      pintar();
    } catch (err) {
      lista.replaceChildren(h('p', { className: 'vacio' }, err.message));
    }
  }

  const reiniciar = () => prendido() && avisar('El cambio se aplica cuando reinicies el servidor.');

  async function cambiar(ruta, datos) {
    try {
      await enviar(`/servidores/${s.id}/mods/${ruta}`, datos);
      reiniciar();
    } catch (err) {
      avisar(err.message, true);
    }
    cargar();
  }

  function pintar() {
    descargar.hidden = !mods.some((m) => m.activo && !m.propio);
    const visibles = mods.filter((m) => `${m.titulo} ${m.archivo} ${m.id}`.toLowerCase().includes(filtro));
    if (!visibles.length) {
      lista.replaceChildren(h('p', { className: 'vacio' }, mods.length ? 'Ningún mod coincide con la búsqueda.' : 'Todavía no hay mods. Soltá un modpack o archivos .jar acá arriba.'));
      return;
    }
    lista.replaceChildren(h('table', { className: 'tabla' },
      h('thead', {}, h('tr', {}, ['Activo', 'Mod', 'Versión', 'Tamaño', ''].map((t, i) => h('th', { className: i === 2 || i === 3 ? 'ocultable' : '' }, t)))),
      h('tbody', {}, visibles.map((m) => h('tr', { className: m.activo ? '' : 'inactivo' },
        h('td', {}, h('input', {
          type: 'checkbox', checked: m.activo, disabled: m.propio, 'aria-label': `Activar ${m.titulo || m.archivo}`,
          onchange: (e) => cambiar('activar', { archivos: [m.archivo], activo: e.target.checked }),
        })),
        h('td', {},
          h('div', { className: 'nombre' }, m.titulo || m.archivo.replace(/\.jar(\.disabled)?$/, '')),
          h('div', { className: 'suave chico' }, m.archivo),
          !['desconocido', propio].includes(m.cargador) && h('span', { className: 'marca' }, `No es de ${NOMBRES[propio]}: ${NOMBRES[m.cargador]}`),
          m.propio && h('span', { className: 'suave chico' }, `Lo pone el gestor ${PARA[m.id] ?? 'para que entre Bedrock'}`),
          crossplay && !m.propio && m.bedrock === 'no' && h('span', { className: 'marca' }, 'Con este mod no entra Bedrock'),
          crossplay && !m.propio && m.bedrock === 'duda' && h('span', { className: 'marca' }, 'Sin datos: probalo con el jugador de Bedrock'),
          !crossplay && m.solo_cliente && h('span', { className: 'marca' }, 'Solo para el jugador, puede trabar el servidor')),
        h('td', { className: 'ocultable num' }, m.version),
        h('td', { className: 'ocultable num' }, tamano(m.tamano)),
        h('td', {}, !m.propio && boton('Eliminar', async () => {
          const si = await preguntar({
            titulo: `¿Eliminar ${m.titulo || m.archivo}?`,
            cuerpo: [h('p', {}, 'Se borra del servidor. Si solo querés probar sin él, destildalo.')],
            botones: [{ texto: 'Eliminar', valor: true, clase: 'peligro' }],
          });
          if (si) cambiar('borrar', { archivos: [m.archivo] });
        }, 'fantasma malo menor')))))));
  }

  async function agregarJars(archivos) {
    const subida = await subir(archivos, (p) => { estado.textContent = `Subiendo ${p}%`; });
    estado.textContent = 'Acomodando los mods';
    const r = await enviar(`/servidores/${s.id}/mods`, { subida });
    if (r.agregados.length) avisar(r.agregados.length === 1 ? 'Se agregó 1 mod.' : `Se agregaron ${r.agregados.length} mods.`);
    if (r.reemplazados.length) avisar(`Quedó desactivada la versión anterior de: ${r.reemplazados.join(', ')}.`);
    if (r.rechazados.length) avisar(`No se agregaron: ${r.rechazados.map((x) => `${x.archivo} (${NOMBRES[x.cargador] ?? 'no es un mod'})`).join(', ')}.`, true);
    avisarIncompatibles(r.incompatibles);
    if (r.agregados.length) reiniciar();
  }

  function avisarIncompatibles(nombres) {
    if (nombres?.length) avisar(`Quedaron desactivados porque Bedrock no puede usarlos: ${nombres.join(', ')}.`, true);
  }

  async function sumar(elegir) {
    try {
      estado.textContent = 'Consultando Modrinth';
      const pedido = elegir(s.id);
      estado.textContent = elegir === elegirDesdeJava ? 'Comparando los mods con Modrinth' : '';
      const proyectos = await pedido;
      estado.textContent = '';
      if (!proyectos.length) return;
      const r = await correr(`/servidores/${s.id}/compatibles`, { proyectos });
      avisar(r.agregados.length ? `Se agregaron ${r.agregados.length} archivos de mods.` : 'Ya estaban instalados.');
      if (r.agregados.length) reiniciar();
      cargar();
    } catch (err) {
      estado.textContent = '';
      avisar(err.message, true);
    }
  }

  async function instalarPack(archivo) {
    if (prendido()) throw new Error('Apagá el servidor antes de instalar un modpack.');
    const subida = await subir([archivo], (p) => { estado.textContent = `Subiendo ${p}%`; });
    estado.textContent = 'Revisando el modpack';
    const p = await enviar(`/servidores/${s.id}/modpack/analizar`, { subida });
    estado.textContent = '';
    const descartar = () => pedir(`/subidas/${subida}`, { metodo: 'DELETE' });
    if (p.sin_bajar) {
      await descartar();
      await preguntar({
        titulo: 'Ese archivo no trae los mods',
        cuerpo: [
          h('p', {}, `Es una exportación de CurseForge: trae la lista de ${p.sin_bajar} mods, pero no los archivos.`),
          h('p', {}, 'En la app de CurseForge abrí la carpeta del modpack, comprimí en un .zip las carpetas mods, config y las demás que use, y soltá ese .zip acá.'),
        ],
        botones: [], cancelar: 'Entendido',
      });
      return;
    }
    const { config, hay_mundo, opciones } = actual();
    const distinta = !crossplay && p.minecraft && p.forge && (p.minecraft !== config?.minecraft || p.forge !== config?.forge);
    const baja = distinta && hay_mundo && config && String(p.minecraft).localeCompare(config.minecraft, 'es', { numeric: true }) < 0;
    const usarVersion = h('input', { type: 'checkbox', checked: !baja });
    const reemplazar = h('input', { type: 'checkbox', checked: true });
    const si = await preguntar({
      titulo: p.nombre || archivo.name,
      cuerpo: [
        h('dl', { className: 'datos' },
          h('dt', {}, 'Formato'), h('dd', {}, p.formato),
          h('dt', {}, 'Mods'), h('dd', {}, String(p.mods)),
          p.minecraft && [h('dt', {}, 'Versión'), h('dd', {}, `Minecraft ${p.minecraft}${p.forge ? `, Forge ${p.forge}` : ''}`)],
          p.carpetas.length > 0 && [h('dt', {}, 'También copia'), h('dd', {}, p.carpetas.join(', '))]),
        p.otro_cargador.length > 0 && h('p', { className: 'nota' }, `Estos no son de ${NOMBRES[propio]} y pueden hacer fallar el arranque: ${p.otro_cargador.join(', ')}.`),
        p.solo_cliente.length > 0 && h('p', { className: 'nota' }, `Estos son solo para el jugador. Si el servidor no arranca, desactivalos primero: ${p.solo_cliente.join(', ')}.`),
        crossplay && p.minecraft && p.minecraft !== config?.minecraft && h('p', { className: 'nota' }, `Es para Minecraft ${p.minecraft} y este servidor usa ${config?.minecraft ?? 'la última'}: puede no arrancar.`),
        crossplay && h('p', { className: 'suave chico' }, 'Los mods con los que Bedrock no puede entrar quedan desactivados.'),
        distinta && h('label', { className: 'tilde' }, usarVersion, h('span', {}, 'Poner el servidor en la versión del modpack')),
        baja && h('p', { className: 'nota' }, `El mundo está en Minecraft ${config.minecraft}. Bajar a la ${p.minecraft} puede dañarlo.`),
        !distinta && !config && h('p', { className: 'nota' }, 'Elegí la versión en Ajustes antes de prender.'),
        h('label', { className: 'tilde' }, reemplazar, h('span', {}, 'Sacar los mods y la configuración que hay ahora')),
        h('p', { className: 'suave chico' }, 'Si ya hay un mundo o mods, antes se hace un backup completo.'),
      ],
      botones: [{ texto: 'Instalar', valor: true }],
    });
    if (!si) {
      await descartar();
      return;
    }
    const version = distinta && usarVersion.checked
      ? { minecraft: p.minecraft, forge: p.forge, memoria: config?.memoria, opciones, aceptoBajar: Boolean(baja) }
      : null;
    const r = await correr(`/servidores/${s.id}/modpack`, { subida, reemplazar: reemplazar.checked, version }, 'Modpack instalado.');
    avisarIncompatibles(r?.incompatibles);
  }

  async function recibir(archivos) {
    try {
      const jars = archivos.filter((a) => /\.jar$/i.test(a.name));
      const packs = archivos.filter((a) => /\.(zip|mrpack)$/i.test(a.name));
      if (jars.length + packs.length !== archivos.length) throw new Error('Solo se aceptan archivos .zip, .mrpack y .jar.');
      if (packs.length > 1 || (packs.length && jars.length)) throw new Error('Soltá un solo modpack, o varios .jar juntos.');
      if (packs.length) await instalarPack(packs[0]);
      else await agregarJars(jars);
    } catch (err) {
      avisar(err.message, true);
    }
    estado.textContent = '';
    cargar();
  }

  cargar();
  return {
    el: [
      crossplay && h('div', { className: 'cabecera' },
        h('p', { className: 'suave' }, 'Este modo tiene su propio mundo y su lista de mods. Usa Fabric y solo mods que van en el servidor, porque Bedrock no puede instalar mods de Java.'),
        boton('Buscar mods compatibles', () => sumar(elegirCompatibles), 'principal'),
        boton('Traer los de Solo Java', () => sumar(elegirDesdeJava))),
      zona({
        texto: 'Soltá acá el modpack o los mods', multiple: true, acepta: '.zip,.mrpack,.jar', alElegir: recibir,
        detalle: `Mods de ${NOMBRES[propio]}: un .zip con la carpeta mods, un .mrpack de Modrinth o varios .jar. El gestor los acomoda en el servidor.`,
      }),
      estado,
      h('div', { className: 'linea' }, h('input', {
        type: 'search', placeholder: 'Buscar un mod', 'aria-label': 'Buscar un mod',
        oninput: (e) => {
          filtro = e.target.value.toLowerCase();
          pintar();
        },
      }), descargar),
      lista,
    ].filter(Boolean),
  };
}
