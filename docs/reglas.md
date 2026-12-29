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
