# La VM

Todo vive en `CARPETA_VM` (por defecto `/home/ubuntu/minecraft`):

```
minecraft/
├── vanilla/          compose.json, gestor.json (versión y ajustes) y data/ (el servidor)
├── modeado/          Con mods, Solo Java (Forge)
├── crossplay/        Con mods, Java y Bedrock (Fabric)
├── backups/<servidor>/
├── consolas/         cuenta y complemento para consolas; tiene una sesión iniciada, no compartirla
└── .gestor/          copia del ayudante
```

- **Imagen:** `itzg/minecraft-server`, con el Java que pide cada versión de Minecraft.
- **Puertos:** TCP 25565 (Java) y TCP y UDP 19132 (Bedrock), abiertos en la Security List de Oracle. RCON (25575) no se publica.
- **Uno a la vez:** comparten los puertos, así que al prender uno se apaga el otro.
- **Reinicio de la VM:** vuelve a prenderse solo lo que estaba prendido.
- **Backups:** quedan en el disco de la VM y no se borran solos. Conviene descargar los importantes.
  *Mundo* guarda el mundo, los operadores y las listas; *Completo* suma mods, configuración y versión.
- **Seguridad:** el panel escucha solo en `127.0.0.1` y la clave SSH no sale de la PC. La huella de la VM
  se guarda en `known_host.json`; si se recrea la VM, hay que borrar ese archivo.
- **EULA:** los servidores arrancan solo si se aceptó al conectar la VM (`EULA_ACEPTADO=true` en el `.env`).
