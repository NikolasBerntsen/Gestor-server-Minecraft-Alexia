# Java y Bedrock juntos

Cada tarjeta tiene un selector: **Solo Java** o **Java y Bedrock**.

- **Vanilla:** es el mismo mundo en los dos modos. Se cambia con el servidor apagado.
- **Con mods:** cada modo tiene su mundo, su lista de mods y sus backups. Un mundo con bloques de mods se
  rompería al abrirlo sin ellos.

## Cómo funciona

El modo crossplay usa Fabric con [Geyser](https://geysermc.org), que traduce entre las dos ediciones, y
Floodgate, que deja entrar con la cuenta de Microsoft sin comprar Java. Se actualizan solos cada vez que se
prende el servidor. No existen para Forge: por eso el modo Solo Java usa Forge y este no.

## Qué mods sirven

Bedrock no puede instalar mods de Java, así que solo sirven los que alcanza con tener en el servidor:
estructuras, biomas, mazmorras, comodidades y rendimiento. Los que agregan bloques, objetos o criaturas
propias, como Create, no.

- **Buscar mods compatibles:** busca en Modrinth y muestra solo los que sirven. Agrega lo que cada uno necesite.
- **Traer los de Solo Java:** revisa los mods del otro modo e instala los que tengan una versión compatible.
- Al soltar archivos, los que obligan al jugador a tener el mod quedan desactivados.
- *Sin datos* quiere decir que Modrinth no sabe: hay que probarlo con el jugador de Bedrock.

La clasificación la carga el autor de cada mod, así que alguno puede fallar igual.

## La versión

Funciona solo con la versión de Minecraft que acepta Geyser, casi siempre la última. Como Bedrock se
actualiza solo, cada tanto hay que subir la del servidor: Ajustes lo avisa y antes se hace un backup.
En los días posteriores a una versión nueva, el jugador de Bedrock puede quedar afuera hasta que Geyser se
actualice; se resuelve reiniciando el servidor.

## Si Bedrock no puede entrar

1. Que estén abiertos los puertos TCP y UDP 19132 en la Security List de Oracle.
2. Que el jugador tenga Minecraft actualizado.
3. Reiniciar el servidor, para que baje el último Geyser.
4. En una consola, repasar los pasos de la [app de LAN](conectarse.md#con-una-app-de-lan).
