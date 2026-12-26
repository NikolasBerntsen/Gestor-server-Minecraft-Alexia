# Cómo conectarse

Hay un solo servidor prendido a la vez y todos comparten la dirección: la IP de la VM. Quien entra cae
siempre en el que esté prendido. Al prender uno, el gestor apaga el otro y guarda su mundo.

El botón **Cómo conectarse** de cada tarjeta muestra estos pasos con la IP y la versión del momento, y los
copia para mandarlos.

## Qué necesita cada jugador

| Servidor | Java | Bedrock |
|---|---|---|
| Vanilla, Solo Java | La misma versión de Minecraft | No entra |
| Vanilla, Java y Bedrock | La misma versión de Minecraft | Entra |
| Con mods, Solo Java | La misma versión de Forge y los mismos mods | No entra |
| Con mods, Java y Bedrock | La misma versión de Minecraft, sin mods | Entra |

## Minecraft Java

1. Abrir la versión que muestra la tarjeta (en **Con mods, Solo Java**, el perfil de Forge con los mods).
2. **Multijugador → Agregar servidor**.
3. Dirección: la IP. El puerto 25565 es el normal y no hace falta escribirlo.

## Minecraft Bedrock: celular, tablet o Windows

1. Actualizar Minecraft y entrar con una cuenta de Microsoft. No hace falta tener Java.
2. **Jugar → Servidores → Agregar servidor**.
3. Dirección: la IP. Puerto: 19132.

En el servidor su nombre aparece con un punto adelante (`.Nombre`). Si el servidor admite solo jugadores
permitidos, se agrega desde la consola con `fwhitelist add Nombre`.

## Minecraft Bedrock: Xbox, PlayStation o Switch

Las consolas no dejan escribir la dirección de un servidor propio. Se resuelve con una cuenta de Microsoft
aparte, que hace de "amigo": el servidor aparece como la partida de ese amigo.

### Una sola vez, quien maneja el servidor

1. Crear una cuenta de Microsoft nueva, entrar con ella en [xbox.com](https://www.xbox.com) y elegir un nombre
   de jugador. Tiene que tener contraseña. No usar una cuenta personal: la herramienta imita a un jugador, y
   Microsoft podría suspenderla.
2. En la privacidad de esa cuenta, dejar que los amigos vean si está conectada.
3. En el gestor, con el servidor en **Java y Bedrock**: **Ajustes → Permitir consolas**, guardar y prender.
4. La tarjeta muestra un código: abrir [microsoft.com/link](https://www.microsoft.com/link), entrar con la cuenta
   nueva y ponerlo. Si el código venció, reiniciar el servidor.

El vínculo sirve para Vanilla y para Con mods, y queda guardado.

### Cada jugador

1. Actualizar Minecraft y entrar con su cuenta de Microsoft (en PlayStation y Switch, vincularla en el juego).
2. En la pantalla de amigos de Minecraft, agregar a la cuenta que muestra la tarjeta. Se acepta sola.
3. Esperar un minuto: el servidor aparece entre las partidas de amigos. Entrar desde ahí.

Si pasa 15 días sin entrar, la cuenta lo saca de amigos y hay que agregarla de nuevo. La consola puede pedir
su suscripción para jugar en línea.

### Si no funciona

Geyser documenta [otras formas](https://geysermc.org/wiki/geyser/using-geyser-with-consoles/). La más simple es
una app gratuita en un celular de la misma red Wi-Fi (MCCompanion o BridgePlay): se carga la IP y el puerto
19132, y el servidor aparece en la consola como partida local.
