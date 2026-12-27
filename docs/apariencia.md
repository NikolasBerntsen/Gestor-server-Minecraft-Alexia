# Foto, nombre y skins

Se cambian en **Ajustes** y se aplican al reiniciar el servidor.

## Cómo se ve en la lista de servidores

- **Foto:** cualquier imagen, elegida o soltada sobre el recuadro. Se recorta en cuadrado y se guarda como `server-icon.png` de 64x64. La ven los
  de Java; Bedrock no muestra fotos de servidores.
- **Nombre, color y segunda línea.** La muestra de Ajustes es aproximada: la letra del juego es otra.
- **No mostrar quiénes están jugando:** deja solo la cantidad.

## Skins

Todos los servidores llevan el mod [SkinRestorer](https://modrinth.com/mod/skinrestorer), que el gestor instala
solo al guardar los ajustes o al prender. Va en el servidor: los jugadores no instalan nada. Busca en Mojang la skin
por el nombre del jugador, aunque no se exija cuenta original. Quien no tiene cuenta premium puede elegir una:

| Comando | Qué hace |
|---|---|
| `/skin set mojang Nombre` | Usa la skin de esa cuenta premium |
| `/skin set web classic "https://..."` | Usa una imagen; `slim` en lugar de `classic` para brazos finos |
| `/skin clear` | Vuelve a la de siempre |

Desde la consola se agrega el jugador al final: `skin set mojang Nombre Jugador`.

- **Vanilla, Solo Java** corre sobre Fabric para poder cargarlo. Se juega igual y se entra con el Minecraft común.
- Si no hay mod para una versión de Minecraft, el servidor arranca sin él y Ajustes lo avisa.
- Si en Mods ya hay un SkinRestorer o SkinsRestorer puesto a mano, el gestor usa ese y no agrega otro.
