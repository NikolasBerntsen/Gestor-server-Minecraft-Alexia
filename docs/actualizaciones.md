# Instalación y actualizaciones

## Instalarlo en otra PC

1. Instalar [Node.js](https://nodejs.org) 20 o superior.
2. Bajar el repositorio en una carpeta fija. Mientras sea privado, clonarlo con GitHub Desktop y una cuenta
   con acceso; si es público, alcanza con **Code → Download ZIP**.
3. Copiar `.env.example` como `.env` y completar la IP de la VM y la ruta de la clave SSH. Si la clave está
   en la misma carpeta, alcanza con su nombre; los archivos `.key` no se suben a Git.
4. Doble clic en `start.bat`. Para el acceso directo del Escritorio, doble clic en `crear-acceso-directo.bat`.

La clave SSH da control total de la VM: conviene que cada persona tenga la suya, así se puede quitar una
sin cambiar las demás.

## Cómo se actualiza

El gestor busca una versión nueva al abrirse, cada seis horas y desde **Configuración → Buscar
actualizaciones**. Si la hay, muestra un cartel con las novedades. Al aceptar, descarga el código, lo
reemplaza y se vuelve a abrir.

- No toca `.env`, la clave SSH ni `known_host.json`, y los servidores de Minecraft siguen prendidos.
- Si la descarga falla, queda la versión que estaba.
- En una carpeta clonada con Git descarga los cambios y aplica el avance directo al commit revisado.
  Si hay cambios locales en conflicto, no actualiza.
- El repositorio tiene que ser público, salvo en las PC donde se clonó con Git y una cuenta con acceso.

## Publicar una versión nueva

1. En `package.json`, subir `version` (por ejemplo, de `1.0.0` a `1.1.0`) y escribir las `novedades`.
2. Subir el cambio a la rama `main`.

Sin subir `version` no se avisa a nadie. El repositorio de donde se baja es el campo `repository` de
`package.json`, con el formato `usuario/repositorio`.
