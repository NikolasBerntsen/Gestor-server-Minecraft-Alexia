# Cómo conectarse

Hay un solo servidor prendido a la vez y todos comparten la dirección: la IP de la VM. Quien entra cae
siempre en el que esté prendido. Al prender uno, el gestor apaga el otro y guarda su mundo.

El botón **Cómo conectarse** de cada tarjeta muestra estos pasos con la IP y la versión del momento, y los
copia para mandarlos. **Copiar para Discord** arma un mensaje con la IP de Java y la de Bedrock ya con formato, y
**Copiar IP** copia solo la dirección. También se copia tocando la IP o el puerto en la tarjeta.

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

Las consolas no dejan escribir la dirección de un servidor propio. Se resuelve con una app en el celular que
muestra el servidor como si fuera una partida de la red local. En el servidor no hay que configurar nada:
alcanza con que esté en **Java y Bedrock** y prendido.

### Con una app de LAN

1. Actualizar Minecraft en la consola y entrar con una cuenta de Microsoft.
2. En un celular conectado al mismo Wi-Fi que la consola, instalar la app, por ejemplo
   [BedrockTogether](https://bedrocktogether.net).
3. Cargar la IP de la VM y el puerto 19132, y tocar **Run**. Dejar la app abierta y la pantalla prendida.
4. En la consola, entrar a **Jugar** y buscar la partida LAN, en **Mundos** o en **Amigos** según la versión.
   Si pregunta si se confía en el servidor, aceptar.

Cada casa necesita su celular con la app. La consola puede pedir su suscripción para jugar en línea.

Si la partida no aparece:

- El celular tiene que estar en el mismo Wi-Fi, sin VPN ni datos móviles, y no en una red de invitados.
- En iPhone, permitirle a la app el acceso a la red local.
- En el router, desactivar el aislamiento entre dispositivos (*AP isolation*).
- En Switch hay fuentes que dicen que funciona y otras que no: probarlo antes de contar con eso. La
  alternativa es la de abajo.

### Sin celular: como partida de un amigo

Es opcional. Usa una cuenta de Microsoft aparte, que hace de "amigo": el servidor aparece como su partida.

Una sola vez, quien maneja el servidor:

1. Crear una cuenta de Microsoft nueva, entrar con ella en [xbox.com](https://www.xbox.com) y elegir un nombre
   de jugador. Tiene que tener contraseña. No usar una cuenta personal: la herramienta imita a un jugador, y
   Microsoft podría suspenderla.
2. En la privacidad de esa cuenta, dejar que los amigos vean si está conectada.
3. En el gestor, con el servidor en **Java y Bedrock**: **Ajustes → Mostrar el servidor a las
   consolas como partida de un amigo**, guardar y prender.
4. La tarjeta muestra un código: abrir [microsoft.com/link](https://www.microsoft.com/link), entrar con la cuenta
   nueva y ponerlo. Si el código venció, reiniciar el servidor.

El vínculo sirve para Vanilla y para Con mods, y queda guardado.

Cada jugador:

1. Actualizar Minecraft y entrar con su cuenta de Microsoft (en PlayStation y Switch, vincularla en el juego).
2. En la pantalla de amigos de Minecraft, agregar a la cuenta que muestra la tarjeta. Se acepta sola.
3. Esperar un minuto: el servidor aparece entre las partidas de amigos. Entrar desde ahí.

Si pasa 15 días sin entrar, la cuenta lo saca de amigos y hay que agregarla de nuevo. Geyser documenta
[otras formas](https://geysermc.org/wiki/geyser/using-geyser-with-consoles/).
