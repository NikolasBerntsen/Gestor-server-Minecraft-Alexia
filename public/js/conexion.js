import { avisar, boton, h, preguntar } from './dom.js';

export async function copiar(texto, aviso) {
  try {
    await navigator.clipboard.writeText(texto);
    avisar(aviso);
  } catch {
    avisar('El navegador no dejó copiar. Seleccioná el texto y copialo a mano.', true);
  }
}

/** Un dato que se copia al tocarlo. */
export const copiable = (texto, aviso) =>
  h('button', { type: 'button', className: 'copiable', title: 'Copiar', 'aria-label': `Copiar ${texto}`, onclick: () => copiar(texto, aviso) }, texto);

// Discord interpreta estos signos como formato.
const literal = (texto) => texto.replace(/§./g, '').replace(/[\\*_~`|>#[\]]/g, '\\$&');

/** Mensaje con el formato de Discord para invitar al servidor. */
export function mensajeDiscord(s) {
  const version = s.config?.minecraft;
  return [
    `# ${literal(s.opciones.motd) || 'Servidor de Minecraft'}`,
    ...(s.opciones.descripcion ? [`*${literal(s.opciones.descripcion)}*`] : []),
    '',
    '**Java** (PC)',
    `> IP: \`${s.direccion}\``,
    version && `> Versión: \`${version}\``,
    s.tipo === 'forge' && `> Con mods: Forge \`${s.config?.forge ?? ''}\` y los mismos mods del servidor`,
    ...(s.crossplay ? ['', '**Bedrock** (celular, tablet, Windows y consolas)',
      `> IP: \`${s.direccion}\``, `> Puerto: \`${s.puertos.bedrock}\``,
      '> En consola se entra con una app de LAN en el celular, como BedrockTogether'] : []),
  ].filter((l) => l === '' || l).join('\n');
}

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
    ]) : pasos('Minecraft en PlayStation, Xbox o Switch', [
      'Actualizá Minecraft y entrá con tu cuenta de Microsoft.',
      'En un celular conectado al mismo Wi-Fi que la consola, instalá una app que muestre el servidor como partida LAN, por ejemplo BedrockTogether.',
      `En la app poné la dirección ${s.direccion} y el puerto ${s.puertos.bedrock}, y tocá Run.`,
      'Dejá la app abierta y la pantalla prendida.',
      'En la consola entrá a Jugar y buscá la partida LAN en Mundos o en Amigos. Si pregunta si confiás en el servidor, aceptá.',
      'Si no aparece: sacá la VPN y los datos móviles del celular, no uses una red de invitados y, en iPhone, permitile a la app usar la red local. En Switch puede no aparecer.',
    ])),
  ];
}

export async function mostrarConexion(s) {
  const cuerpo = guia(s);
  const quiere = await preguntar({
    titulo: `Cómo entrar a ${s.nombre}`, cuerpo,
    botones: [{ texto: 'Copiar instrucciones', valor: true }], cancelar: 'Cerrar',
  });
  if (!quiere) return;
  const texto = cuerpo.filter((e) => e.tagName !== 'P')
    .map((e) => (e.tagName === 'OL' ? [...e.children].map((li, i) => `${i + 1}. ${li.textContent}`).join('\n') : e.textContent)).join('\n');
  await copiar(texto, 'Instrucciones copiadas.');
}

/** Dos botones para elegir quiénes pueden entrar. */
export const selectorModo = (crossplay, alElegir, extra = {}) =>
  h('div', { className: 'modo', role: 'group', 'aria-label': 'Quiénes pueden entrar' },
    [[false, 'Solo Java'], [true, 'Java y Bedrock']].map(([valor, texto]) =>
      boton(texto, () => valor !== crossplay && alElegir(valor), 'menor', { 'aria-pressed': String(valor === crossplay), ...extra })));
