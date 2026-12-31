# Reglas del juego

La pestaña **Reglas** tiene dos partes.

- **Reglas:** se cambian con el servidor prendido y valen en el momento. Aparecen las que tenga esa versión de Minecraft
  y las que agreguen los mods. Quedan guardadas en el mundo: en un mundo nuevo vuelven a las de siempre.
- **Servidor:** no expulsar al que parece volar, protección del spawn, inactividad y distancias. Valen al reiniciar.

## Dormir

Minecraft solo acepta un porcentaje y redondea para arriba. Para pedir la mitad redondeada para abajo, o una cantidad
fija, el gestor pone en el mundo el paquete de datos `gestor-dormir`, que corrige el porcentaje cuando cambia la cantidad
de jugadores. Funciona con el gestor cerrado y se conserva en un mundo nuevo.

- Se cuentan los jugadores del mundo normal, sin los del Nether, el End ni los espectadores. Así lo hace Minecraft.
- Al pasar Con mods a la 1.21.11 o posterior hay que volver a tocar **Aplicar**: la regla cambió de nombre.

## Ítems del piso

Minecraft borra los ítems a los 5 minutos, pero solo cerca de los jugadores: los que quedan más lejos que la distancia de
simulación no se borran y cargan al servidor. El paquete de datos `gestor-limpieza` los borra todos cada tantas horas de
servidor prendido, con avisos en el chat a los 5, 3, 2 y 1 minutos y a los 30 y 10 segundos.

| Comando | Qué hace |
|---|---|
| `/posponer` | Suma 5 minutos. Sirve cuando ya empezaron los avisos, y se puede repetir. |
| `/limpiar` | Los borra en 15 segundos. Otro jugador lo puede posponer. |

- Los usa cualquier jugador. En los servidores con Fabric los agrega el mod
  [Melius Commands](https://modrinth.com/mod/melius-commands), que el gestor instala al prender y los jugadores no necesitan.
- Con Forge, o hasta reiniciar, se escriben `/trigger posponer` y `/trigger limpiar`. En Java también se puede tocar el botón del aviso.
- La cuenta sigue donde estaba después de un reinicio.

## Reinicios automáticos

El servidor se reinicia todos los días a las horas elegidas, en hora de Argentina. Lo hace la VM con una tarea de `cron`,
así que funciona con el gestor cerrado. Avisa en el chat 5 minutos, 1 minuto, 30 y 10 segundos antes.

- Si el servidor está apagado, no lo prende. Si hay un backup u otra tarea del gestor en curso, espera hasta media hora.
- El resultado del último queda en `.gestor/reinicio-<servidor>.log`, en la carpeta de la VM.

## Ir adonde está otro jugador

En servidores con Fabric, cualquiera escribe `/tpa nombre` y el otro acepta con `/tpaceptar` (o `/tpaccept`, o tocando el
aviso). El pedido vence al minuto y también cruza dimensiones. Nadie gana permisos: `/tp` sigue siendo solo de los operadores.

## Ir a los waypoints

En servidores con Fabric, cualquiera puede tocar **Teletransportarse** en un waypoint de
[Xaero's Minimap](https://modrinth.com/mod/xaeros-minimap) sin ser operador ni configurar nada. Sin el mod, `/ir x y z` hace lo mismo.

- Xaero manda `/tp @s x y z`. El gestor deja pasar solo eso, con Melius Commands: `/tp` con el nombre de otro jugador sigue
  siendo de los operadores.
- El servidor no distingue un waypoint de otra coordenada: el que activa esto permite ir a cualquier lado.
- No sirve para un waypoint de otra dimensión. Xaero usa `/execute` para esos, y abrirlo dejaría actuar en nombre de otros.

## Ver inventarios

El gestor instala [InvView](https://modrinth.com/mod/invview) en los servidores con Fabric, y los jugadores no lo necesitan.
Quienes están en la lista de **Comandos** usan `/view inv nombre` y `/view echest nombre`, con el otro conectado o no.
Un inventario de alguien desconectado hay que cerrarlo antes de que entre: al cerrar se guarda lo que se veía.
