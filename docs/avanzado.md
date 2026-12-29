# Opciones avanzadas

Están en la pestaña **Avanzado** de cada servidor y se usan con el servidor apagado. Antes de borrar datos se
guarda un backup llamado `antes-de-reiniciar`; para deshacer, se restaura desde **Mundo y backups**.

| Opción | Borra | Queda |
|---|---|---|
| Mundo nuevo | El mundo y lo que tenía cada jugador | Mods, ajustes, paquetes de datos y, salvo que se pida, las listas de operadores y permitidos |
| Regenerar Nether o End | Esa dimensión | El resto del mundo y los inventarios |
| Reiniciar jugadores (todos o uno) | Inventario, cofre de Ender, experiencia, logros y estadísticas | El mundo y los cofres comunes |
| Configuración de los mods | La carpeta `config` | Los mods y la conexión con Bedrock |
| Reinstalar | Los archivos de Minecraft, Forge o Fabric | Todo lo demás |
| Borrar todo | El servidor completo | Los backups |

- Minecraft guarda los inventarios adentro del mundo: por eso un mundo nuevo también reinicia a los jugadores.
- Al regenerar el End antes de la versión 26.1, el dragón ya derrotado no vuelve solo.
- Los backups no se borran solos. Después de varios reinicios conviene eliminar los que sobren.

## Comandos en el juego

En la pestaña **Comandos** se activan o desactivan los cheats (`/gamemode`, `/give`, `/tp`) para los jugadores
elegidos. El gestor les da o les saca el permiso con `op` y `deop`, con el servidor prendido, y puede avisar en el chat.

- El permiso es de nivel 2: alcanza para esos comandos, pero no para apagar el servidor, expulsar ni dar permiso a otros.
- El jugador tiene que haber entrado al menos una vez; si no, Minecraft anota el permiso con otra identidad.
- La protección del spawn está desactivada, y se puede cambiar en **Reglas**. Minecraft la aplica cuando hay algún operador, y los demás no podrían
  construir ni romper a 16 bloques del punto de inicio.
- Los que reciben `op` desde la consola también aparecen en la lista.
