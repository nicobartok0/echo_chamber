<#
.SYNOPSIS
    Desinstala el helper de Windows del Echo Chamber.

.DESCRIPTION
    Para correrlo en una consola de PowerShell como administrador.

    .\desinstalar.ps1
#>

$ErrorActionPreference = 'Stop'

$nombreServicio = 'EchoChamberHelper'
$destino = Join-Path $env:ProgramFiles 'Echo Chamber\helper'

function Info($mensaje) { Write-Host "==> $mensaje" -ForegroundColor Cyan }
function Ok($mensaje) { Write-Host "    $mensaje" -ForegroundColor Green }

Info "Deteniendo el servicio $nombreServicio"
& sc.exe stop $nombreServicio *> $null
Start-Sleep -Seconds 2
& sc.exe delete $nombreServicio *> $null
Ok "Servicio eliminado"

Info "Quitando las politicas de la maquina"
$rutaPolicies = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
foreach ($nombre in @('DisableCAD', 'DisableTaskMgr', 'legalnoticecaption', 'legalnoticetext')) {
    if (Test-Path $rutaPolicies) {
        Remove-ItemProperty -Path $rutaPolicies -Name $nombre -ErrorAction SilentlyContinue
    }
}
Ok "Politicas de la maquina quitadas"

if (Test-Path $destino) {
    Remove-Item -Recurse -Force $destino
    Ok "Archivos del helper borrados"
}

Write-Host ""
Write-Host "Helper desinstalado." -ForegroundColor Green
