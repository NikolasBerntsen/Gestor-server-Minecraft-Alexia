export async function pedir(ruta, { metodo = 'GET', datos } = {}) {
  let r;
  try {
    r = await fetch(`/api${ruta}`, {
      method: metodo,
      headers: { 'X-Gestor': '1', ...(datos && { 'Content-Type': 'application/json' }) },
      body: datos && JSON.stringify(datos),
    });
  } catch {
    throw new Error('El gestor está cerrado. Volvé a abrirlo desde el acceso directo.');
  }
  const cuerpo = await r.json().catch(() => { throw new Error('No se pudo leer la respuesta del gestor.'); });
  if (!r.ok) throw new Error(cuerpo?.error || 'Algo salió mal.');
  return cuerpo;
}

export const enviar = (ruta, datos = {}) => pedir(ruta, { metodo: 'POST', datos });

function subirUno(archivo, subida, alAvanzar) {
  return new Promise((resolve, reject) => {
    // XMLHttpRequest porque fetch no informa el avance de una subida.
    const x = new XMLHttpRequest();
    x.open('POST', `/api/subidas?${new URLSearchParams({ nombre: archivo.name, ...(subida && { subida }) })}`);
    x.setRequestHeader('X-Gestor', '1');
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = (e) => alAvanzar(e.loaded);
    x.onerror = () => reject(new Error('Se cortó la subida.'));
    x.onload = () => {
      let r = {};
      try {
        r = JSON.parse(x.responseText);
      } catch { /* respuesta sin JSON: queda el mensaje genérico */ }
      if (x.status === 200 && r?.subida) resolve(r.subida);
      else reject(new Error(r?.error || 'No se pudo subir el archivo.'));
    };
    x.send(archivo);
  });
}

export async function subir(archivos, alAvanzar) {
  if (new Set(archivos.map((a) => a.name)).size !== archivos.length) {
    throw new Error('Hay dos archivos con el mismo nombre. Renombrá uno antes de subirlos.');
  }
  const total = archivos.reduce((s, a) => s + a.size, 0) || 1;
  let hechos = 0;
  let subida = null;
  for (const archivo of archivos) {
    subida = await subirUno(archivo, subida, (n) => alAvanzar(Math.min(100, Math.round((100 * (hechos + n)) / total))));
    hechos += archivo.size;
  }
  return subida;
}

export async function seguirTarea(id, alAvanzar) {
  for (;;) {
    const t = await pedir(`/tareas/${id}`);
    if (t.estado === 'error') throw new Error(t.mensaje);
    if (t.estado === 'lista') return t.resultado;
    alAvanzar(t);
    await new Promise((r) => setTimeout(r, 900));
  }
}
