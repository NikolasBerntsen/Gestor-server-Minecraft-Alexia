@echo off
rem Bypass vale solo para esta corrida: Windows bloquea los .ps1 que vienen de un ZIP descargado.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0crear-acceso-directo.ps1"
pause
