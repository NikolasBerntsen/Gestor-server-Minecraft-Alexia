export function h(tag, props = {}, ...hijos) {
  const el = document.createElement(tag);
  for (const [clave, valor] of Object.entries(props)) {
    if (valor === undefined || valor === null || valor === false) continue;
    if (clave.startsWith('on')) el.addEventListener(clave.slice(2), valor);
    else if (clave in el && !clave.startsWith('aria') && clave !== 'list') el[clave] = valor;
    else el.setAttribute(clave, valor);
  }
  el.append(...hijos.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

export const boton = (texto, onclick, clase = '', extra = {}) =>
  h('button', { type: 'button', className: `boton ${clase}`, onclick, ...extra }, texto);

export function avisar(texto, mal = false) {
  const el = h('div', { className: `aviso${mal ? ' mal' : ''}` }, texto);
  document.getElementById('avisos').append(el);
  setTimeout(() => el.remove(), mal ? 9000 : 4500);
}

/** Abre un diálogo y devuelve el valor del botón apretado, o null si se cancela. */
export function preguntar({ titulo, cuerpo = [], botones, cancelar = 'Cancelar' }) {
  return new Promise((resolve) => {
    const dialogo = h('dialog', { 'aria-label': titulo });
    const cerrar = (valor) => {
      dialogo.returnValue = valor;
      dialogo.close();
    };
    let elegido = null;
    dialogo.append(h('form', { method: 'dialog', onsubmit: (e) => e.preventDefault() },
      h('h2', {}, titulo),
      h('div', { className: 'cuerpo' }, cuerpo),
      h('div', { className: 'botones' },
        boton(cancelar, () => cerrar('')),
        botones.map((b) => boton(b.texto, () => {
          elegido = b.valor;
          cerrar('ok');
        }, b.clase ?? 'principal')))));
    dialogo.addEventListener('close', () => {
      dialogo.remove();
      resolve(elegido);
    });
    document.body.append(dialogo);
    dialogo.showModal();
  });
}

export function tamano(bytes) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toLocaleString('es-AR', { maximumFractionDigits: 1 })} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Zona para soltar archivos, con botón equivalente para teclado. */
export function zona({ texto, detalle, acepta, multiple = false, alElegir }) {
  const entrada = h('input', {
    type: 'file', accept: acepta, multiple, hidden: true,
    onchange: () => {
      if (entrada.files.length) alElegir([...entrada.files]);
      entrada.value = '';
    },
  });
  const el = h('div', {
    className: 'soltar',
    ondragover: (e) => {
      e.preventDefault();
      el.classList.add('encima');
    },
    ondragleave: () => el.classList.remove('encima'),
    ondrop: (e) => {
      e.preventDefault();
      el.classList.remove('encima');
      if (e.dataTransfer.files.length) alElegir([...e.dataTransfer.files]);
    },
  },
  h('strong', {}, texto), h('span', { className: 'suave chico' }, detalle),
  boton(multiple ? 'Elegir archivos' : 'Elegir archivo', () => entrada.click()), entrada);
  return el;
}
