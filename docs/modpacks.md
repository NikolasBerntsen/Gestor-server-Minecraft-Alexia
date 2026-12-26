# Modpacks y mods

Se sueltan en la pestaña **Mods** del servidor con mods. En *Solo Java* van mods de Forge; en *Java y
Bedrock*, de Fabric y [con límites](crossplay.md).

| Archivo | Qué hace |
|---|---|
| `.zip` con una carpeta `mods` | Copia los mods, `config` y las demás carpetas del paquete |
| `.zip` con varios `.jar` | Los copia como mods |
| `.mrpack` de Modrinth | Descarga en la VM los mods que van en el servidor y comprueba que lleguen sanos |
| `.jar` sueltos | Los agrega; si ya estaba ese mod en otra versión, desactiva la anterior |
| `.zip` exportado de CurseForge | No se puede instalar: trae la lista de mods, no los archivos |

Para un modpack de CurseForge: abrir la carpeta del perfil desde la app, comprimir `mods`, `config` y las
demás carpetas que use, y soltar ese `.zip`.

- **Descargar mods** arma un `.zip` con los mods activos y los pasos para instalarlos en la PC de cada jugador.
- Nunca copia el mundo, el `server.properties`, scripts ni el instalador de Forge que traiga el paquete.
- Si el paquete dice su versión de Minecraft y Forge, ofrece poner el servidor en esa versión.
- Antes de instalar hace un backup completo si ya había un mundo o mods. Para deshacer, se restaura.
- En *Solo Java*, los jugadores necesitan en su PC la misma versión de Forge y los mismos mods.
- Si el servidor no arranca por un mod al que le falta otro, la tarjeta muestra cuál falta.
