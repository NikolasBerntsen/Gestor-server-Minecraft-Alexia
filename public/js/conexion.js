import { avisar, boton, h, preguntar } from './dom.js';

const pasos = (titulo, lista) => [h('h3', {}, titulo), h('ol', {}, lista.map((p) => h('li', {}, p)))];

function guia(s) {
  const version = s.config?.minecraft ?? 'la que elijas en Ajustes';
  const java = pasos('Minecraft Java (PC)', [
    s.tipo === 'forge'
      ? `Instalá Forge ${s.config?.forge ?? ''} para Minecraft ${version} y poné en tu carpeta mods los mismos mods que tiene el servidor.`
      : `Abrí Minecraft Java en la versión ${version}.${s.tipo === 'fabric' ? ' No hace falta instalar mods.' : ''}`,
    'Entrá a Multijugador, Agregar servidor.',
    `Dirección: ${s.direccion}`,
  ]);
  if (!s.crossplay) return java;
  return [...java,
    ...pasos('Minecraft Bedrock (celular, tablet o Windows)', [
      'Actualizá Minecraft y entrá con tu cuenta de Microsoft.',
      'Jugar, Servidores, Agregar servidor.',
      `Dirección: ${s.direccion}`,
      `Puerto: ${s.puertos.bedrock}`,
    ]),
    ...(s.config?.consolas ? pasos('Minecraft en Xbox, PlayStation o Switch', [
      'Actualizá Minecraft y entrá con tu cuenta de Microsoft.',
      `En Amigos, agregá a ${s.consolas?.nombre ?? 'la cuenta del servidor'} y esperá un minuto.`,
      'El servidor aparece entre las partidas de amigos: entrá desde ahí.',
    ]) : [h('p', { className: 'suave chico' }, 'Para Xbox, PlayStation o Switch, activá Permitir consolas en Ajustes.')]),
  ];
}

export async function mostrarConexion(s) {
  const cuerpo = guia(s);
  const copiar = await preguntar({
    titulo: `Cómo entrar a ${s.nombre}`, cuerpo,
    botones: [{ texto: 'Copiar instrucciones', valor: true }], cancelar: 'Cerrar',
  });
  if (!copiar) return;
  const texto = cuerpo.filter((e) => e.tagName !== 'P')
    .map((e) => (e.tagName === 'OL' ? [...e.children].map((li, i) => `${i + 1}. ${li.textContent}`).join('\n') : e.textContent)).join('\n');
  await navigator.clipboard.writeText(texto);
  avisar('Instrucciones copiadas.');
}

/** Dos botones para elegir quiénes pueden entrar. */
export const selectorModo = (crossplay, alElegir, extra = {}) =>
  h('div', { className: 'modo', role: 'group', 'aria-label': 'Quiénes pueden entrar' },
    [[false, 'Solo Java'], [true, 'Java y Bedrock']].map(([valor, texto]) =>
      boton(texto, () => valor !== crossplay && alElegir(valor), 'menor', { 'aria-pressed': String(valor === crossplay), ...extra })));
