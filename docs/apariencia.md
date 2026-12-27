# Foto, nombre y skins

Se cambian en **Ajustes** y se aplican al reiniciar el servidor.

## Cómo se ve en la lista de servidores

- **Foto:** cualquier imagen. Se recorta en cuadrado y se guarda como `server-icon.png` de 64x64. La ven los
  de Java; Bedrock no muestra fotos de servidores.
- **Nombre, color y segunda línea.** La muestra de Ajustes es aproximada: la letra del juego es otra.
- **No mostrar quiénes están jugando:** deja solo la cantidad.

## Skins

Con **Exigir cuenta original** activado, las skins de las cuentas premium aparecen solas.

Sin esa opción, Minecraft no las busca. En los servidores **Java y Bedrock**, *Mostrar las skins de las cuentas
premium* suma el mod [SkinRestorer](https://modrinth.com/mod/skinrestorer), que va solo en el servidor y la busca
en Mojang por el nombre del jugador. Quien no tiene cuenta premium puede elegir una:

| Comando | Qué hace |
|---|---|
| `/skin set mojang Nombre` | Usa la skin de esa cuenta premium |
| `/skin set web classic "https://..."` | Usa una imagen; `slim` en lugar de `classic` para brazos finos |
| `/skin clear` | Vuelve a la de siempre |

Desde la consola se agrega el jugador al final: `skin set mojang Nombre Jugador`.

- Si el mod todavía no salió para una versión nueva de Minecraft, el servidor arranca sin él y Ajustes lo avisa.
- En **Con mods, Solo Java** no está la opción: se agrega el SkinRestorer de Forge como cualquier otro mod.
- En **Vanilla, Solo Java** no hay mods: sirve solo *Exigir cuenta original*.
