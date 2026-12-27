import { pedir } from './api.js';
import { avisar, boton, h } from './dom.js';

const LADO = 64;
const COLORES = [['', 'El de siempre', '#aaaaaa'], ['f', 'Blanco', '#ffffff'], ['e', 'Amarillo', '#ffff55'], ['6', 'Dorado', '#ffaa00'],
  ['c', 'Rojo', '#ff5555'], ['d', 'Rosa', '#ff55ff'], ['5', 'Violeta', '#c03fc0'], ['b', 'Celeste', '#55ffff'],
  ['9', 'Azul', '#7777ff'], ['a', 'Verde claro', '#55ff55'], ['2', 'Verde', '#00aa00']];

/** Recorta la imagen al centro y la deja en el PNG de 64x64 que pide Minecraft. */
async function achicar(archivo) {
  let imagen;
  try {
    imagen = await createImageBitmap(archivo);
  } catch {
    throw new Error('No se pudo abrir esa imagen. Probá con un PNG o un JPG.');
  }
  const lado = Math.min(imagen.width, imagen.height);
  const lienzo = h('canvas', { width: LADO, height: LADO });
  const c = lienzo.getContext('2d');
  c.imageSmoothingEnabled = lado > LADO;
  c.imageSmoothingQuality = 'high';
  c.drawImage(imagen, (imagen.width - lado) / 2, (imagen.height - lado) / 2, lado, lado, 0, 0, LADO, LADO);
  return lienzo.toDataURL('image/png').split(',')[1];
}

/** Nombre, descripción y foto, con una muestra de cómo se ve en la lista de Minecraft. */
export function editorPresentacion(s) {
  const o = s.opciones;
  const motd = h('input', { type: 'text', value: o.motd, maxLength: 120 });
  const descripcion = h('input', { type: 'text', value: o.descripcion, maxLength: 120, placeholder: 'Opcional' });
  const color = h('select', {}, COLORES.map(([v, t]) => h('option', { value: v, selected: v === o.color }, t)));
  const negrita = h('input', { type: 'checkbox', checked: o.negrita });
  const ocultarNombres = h('input', { type: 'checkbox', checked: o.ocultarNombres });
  let foto = null;
  let cambio = false;

  const marco = h('button', {
    type: 'button', className: 'marco', title: 'Elegí o soltá una imagen', 'aria-label': 'Elegir foto del servidor',
    onclick: () => entrada.click(),
    ondragover: (e) => {
      e.preventDefault();
      marco.classList.add('encima');
    },
    ondragleave: () => marco.classList.remove('encima'),
    ondrop: (e) => {
      e.preventDefault();
      marco.classList.remove('encima');
      cargar(e.dataTransfer.files[0]);
    },
  });
  const linea1 = h('p', {});
  const linea2 = h('p', {});
  const quitar = boton('Quitar foto', () => poner(null), 'menor');
  const entrada = h('input', {
    type: 'file', accept: 'image/*', hidden: true,
    onchange: () => {
      const [archivo] = entrada.files;
      entrada.value = '';
      cargar(archivo);
    },
  });

  async function cargar(archivo) {
    try {
      if (archivo) poner(await achicar(archivo));
    } catch (err) {
      avisar(err.message, true);
    }
  }

  function dibujar() {
    marco.replaceChildren(foto ? h('img', { src: `data:image/png;base64,${foto}`, alt: 'Foto del servidor' }) : h('span', { className: 'sinfoto' }, 'Soltá una foto'));
    quitar.hidden = !foto;
    linea1.textContent = motd.value;
    linea1.style.color = COLORES.find(([v]) => v === color.value)[2];
    linea1.style.fontWeight = negrita.checked ? '700' : '';
    linea2.textContent = descripcion.value;
  }
  function poner(nueva) {
    foto = nueva;
    cambio = true;
    dibujar();
  }
  for (const control of [motd, descripcion, color, negrita]) control.addEventListener('input', dibujar);
  dibujar();
  pedir(`/servidores/${s.id}/icono`).then(({ png }) => {
    if (cambio) return;
    foto = png;
    dibujar();
  }).catch((err) => avisar(err.message, true));

  const campo = (nombre, control) => h('label', { className: 'campo' }, h('span', {}, nombre), control);
  return {
    el: h('fieldset', {}, h('legend', {}, 'Cómo se ve en la lista de servidores'),
      h('div', { className: 'muestra' }, marco, h('div', {}, linea1, linea2)),
      h('div', { className: 'cabecera' }, boton('Elegir foto', () => entrada.click(), 'menor'), quitar, entrada,
        h('span', { className: 'suave chico' }, `También podés soltarla sobre el recuadro. Se recorta en cuadrado. ${s.crossplay ? 'La foto la ven los de Java: Bedrock no muestra ninguna.' : ''}`)),
      h('div', { className: 'campos' }, campo('Nombre', motd), campo('Segunda línea', descripcion), campo('Color del nombre', color)),
      h('label', { className: 'tilde' }, negrita, h('span', {}, 'Nombre en negrita')),
      h('label', { className: 'tilde' }, ocultarNombres, h('span', {}, 'No mostrar quiénes están jugando.',
        h('span', { className: 'suave chico' }, ' En la lista queda solo la cantidad.')))),
    leer: () => ({
      motd: motd.value, descripcion: descripcion.value, color: color.value, negrita: negrita.checked, ocultarNombres: ocultarNombres.checked,
    }),
    async guardarFoto() {
      if (!cambio) return;
      await pedir(`/servidores/${s.id}/icono`, { metodo: 'PUT', datos: { png: foto } });
      cambio = false;
    },
  };
}
