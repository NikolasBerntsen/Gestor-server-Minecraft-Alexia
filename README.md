# Gestor de Minecraft

Panel local para manejar los servidores de Minecraft que corren en Docker en una VM de Oracle. Corre en
la PC, abre en el navegador y se conecta por SSH: en la VM no queda ningún panel publicado.

- **Vanilla** y **Con mods**, cada uno en modo *Solo Java* o *Java y Bedrock*.
- Hay uno solo prendido a la vez y comparten la dirección: Java por el puerto 25565 y Bedrock por el 19132.

Permite elegir y descargar la versión, prender y apagar, ver la consola y mandar comandos, cargar
modpacks y mods, y hacer, restaurar y descargar backups.

Avisa cuando hay una versión nueva en GitHub y se actualiza solo desde **Configuración**.

## Cómo se usa

Doble clic en `start.bat` o en el acceso directo del Escritorio, que se crea con
`crear-acceso-directo.bat`. El panel abre en http://localhost:4488. Para cerrarlo está el botón
**Cerrar gestor**; los servidores siguen como estaban.

La primera vez pide la IP de la VM y el archivo de la clave SSH; quedan guardados solo en esa PC. Hace falta
Node.js 20 o superior, y en la VM, Docker con Compose y Python 3.8 o superior.

## Carpetas

| Carpeta | Qué hay |
|---|---|
| `server/routes/` | Las rutas de la API local |
| `server/services/` | Versiones, servidores, mods y backups |
| `server/vm/ayudante.py` | Lo que corre en la VM; se copia solo cuando cambia |
| `public/` | La interfaz |
| `test/` | Pruebas |
| `docs/` | Documentación |

## Pruebas

```
npm test
python test/ayudante_test.py
```

Más detalle en [docs/](docs/README.md).
