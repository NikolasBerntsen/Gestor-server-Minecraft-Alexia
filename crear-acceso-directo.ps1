# Deja "Gestor de Minecraft" en el Escritorio. Se puede correr las veces que haga falta.
$ErrorActionPreference = 'Stop'
$destino = Join-Path ([Environment]::GetFolderPath('Desktop')) 'Gestor de Minecraft.lnk'
$acceso = (New-Object -ComObject WScript.Shell).CreateShortcut($destino)
$acceso.TargetPath = Join-Path $PSScriptRoot 'start.bat'
$acceso.WorkingDirectory = $PSScriptRoot
$acceso.IconLocation = (Join-Path $PSScriptRoot 'assets\icono.ico') + ',0'
$acceso.Description = 'Abre el panel de los servidores de Minecraft'
$acceso.WindowStyle = 7
$acceso.Save()
Write-Host "Listo: $destino"
