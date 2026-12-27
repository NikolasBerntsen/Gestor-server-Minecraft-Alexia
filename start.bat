@echo off
chcp 65001 >nul
title Gestor de Minecraft
cd /d "%~dp0"
rem El paquete listo para usar trae su propio Node.js en esta carpeta.
if exist "%~dp0node\node.exe" set "PATH=%~dp0node;%PATH%"

where node >nul 2>nul
if errorlevel 1 (
    echo  Falta Node.js. Instalá la versión 20 o superior desde https://nodejs.org
    pause
    exit /b 1
)
if not exist ".env" (
    echo  Falta el archivo .env. Copiá .env.example como .env y completá los datos de la VM.
    pause
    exit /b 1
)
if exist ".instalar" goto :instalar
if not exist "node_modules\ssh2\package.json" goto :instalar
if not exist "node_modules\express\package.json" goto :instalar
if not exist "node_modules\dotenv\package.json" goto :instalar
goto :arrancar

:instalar
echo  Instalando lo necesario, solo esta vez...
call npm install --no-audit --no-fund
if errorlevel 1 (
    echo  No se pudo instalar. Revisá tu conexión a internet y volvé a intentar.
    pause
    exit /b 1
)

:arrancar
if exist ".instalar" del ".instalar"
rem Va todo en un solo bloque: una actualización reemplaza este archivo mientras corre y cmd
rem sigue leyendo por posición. El 75 es la salida del gestor cuando pide reabrirse. Adentro no va
rem %~f0: si la carpeta tiene paréntesis en el nombre, corta el bloque.
(
    node "server\index.js"
    if errorlevel 76 (
        pause
    ) else if errorlevel 75 (
        set "SIN_NAVEGADOR=1"
        start "" /min cmd /c .\start.bat
    ) else if errorlevel 1 (
        pause
    )
    exit /b
)
