<#
.SYNOPSIS
    Instala el helper de Windows del Echo Chamber.

.DESCRIPTION
    Compila el helper (con el compilador de .NET que ya viene en Windows), lo
    instala como servicio de Windows con privilegios de LocalSystem y aplica las
    politicas de la maquina que hacen que el alumno no pueda salirse.

    Hay que correrlo en una consola de PowerShell como administrador.

    .\instalar.ps1
#>

$ErrorActionPreference = 'Stop'

$raiz = Split-Path -Parent $MyInvocation.MyCommand.Path
$destino = Join-Path $env:ProgramFiles 'Echo Chamber\helper'
$ejecutable = Join-Path $destino 'EchoHelper.exe'
$nombreServicio = 'EchoChamberHelper'

function Info($mensaje) { Write-Host "==> $mensaje" -ForegroundColor Cyan }
function Ok($mensaje) { Write-Host "    $mensaje" -ForegroundColor Green }
function Aviso($mensaje) { Write-Host "    $mensaje" -ForegroundColor Yellow }

# --- 1. Compilar -----------------------------------------------------------
Info "Compilando el helper"

$compiladores = @(
    "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe",
    "$env:WINDIR\Microsoft.NET\Framework\v4.0.30319\csc.exe"
)
$compilador = $compiladores | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $compilador) {
    throw "No encontre el compilador de .NET (csc.exe). Se necesita .NET Framework 4.x en Windows."
}

New-Item -ItemType Directory -Force -Path $destino | Out-Null

& $compilador /nologo /target:exe /platform:x64 /optimize+ `
    /out:"$ejecutable" `
    /reference:System.ServiceProcess.dll `
    /reference:System.Windows.Forms.dll `
    /reference:System.Drawing.dll `
    (Join-Path $raiz 'EchoHelper.cs')

if ($LASTEXITCODE -ne 0) {
    throw "La compilacion del helper fallo."
}
Ok "Helper compilado en $ejecutable"

# --- 2. Instalar el servicio ----------------------------------------------
Info "Instalando el servicio $nombreServicio"

& sc.exe query $nombreServicio *> $null
if ($LASTEXITCODE -eq 0) {
    Aviso "El servicio ya estaba instalado: lo reinicio."
    & sc.exe stop $nombreServicio *> $null
    Start-Sleep -Seconds 2
    & sc.exe delete $nombreServicio *> $null
    Start-Sleep -Seconds 2
}

& sc.exe create $nombreServicio `
    binPath= "`"$ejecutable`"" `
    start= auto `
    obj= "LocalSystem" `
    DisplayName= "Echo Chamber Helper" `
    Description= "Vigila el teclado y avisa a Echo Chamber de los intentos de salida del entorno."

if ($LASTEXITCODE -ne 0) {
    throw "No se pudo instalar el servicio."
}
Ok "Servicio instalado (arranque automatico, LocalSystem)"

& sc.exe failure $nombreServicio reset= 86400 actions= restart/5000/restart/10000/restart/30000 | Out-Null
& sc.exe start $nombreServicio | Out-Null
Ok "Servicio iniciado"

# --- 3. Politicas de la maquina -------------------------------------------
# Estas son de toda la maquina (HKLM) y requieren administrador.
# El resto de politicas (Administrador de tareas, cerrar ventana, menu Ejecutar)
# las aplica la propia app en la sesion del alumno: ver src/helper/politicas.ts.
Info "Aplicando las politicas de la maquina"

$rutaPolicies = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'

# Ctrl+Alt+Del es una "secure attention sequence": no la puede bloquear ninguna
# aplicacion, solo la politica del sistema.
if (-not (Test-Path $rutaPolicies)) {
    New-Item -Path $rutaPolicies -Force | Out-Null
}
Set-ItemProperty -Path $rutaPolicies -Name 'DisableCAD' -Value 1 -Type DWord
Ok "DisableCAD = 1 (no se puede abrir la consola de seguridad con ctrl+alt+del)"

Set-ItemProperty -Path $rutaPolicies -Name 'DisableTaskMgr' -Value 1 -Type DWord
Ok "DisableTaskMgr = 1 (no se puede abrir el Administrador de tareas)"

Set-ItemProperty -Path $rutaPolicies -Name 'legalnoticecaption' -Value 'Echo Chamber' -Type String
Set-ItemProperty -Path $rutaPolicies -Name 'legalnoticetext' -Value 'Esta sesion esta monitoreada por el profesor de la catedra.' -Type String
Ok "Aviso legal del sistema configurado"

# --- 4. Estado -------------------------------------------------------------
Info "Estado"
& sc.exe query $nombreServicio | Select-String -Pattern 'STATE' | ForEach-Object { "    $($_.Line.Trim())" }

Write-Host ""
Write-Host "Helper instalado." -ForegroundColor Green
Write-Host "Para desinstalarlo: .\desinstalar.ps1" -ForegroundColor DarkGray
