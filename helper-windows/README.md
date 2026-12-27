# Helper de Windows

El helper es un **servicio de Windows** (LocalSystem) que hace la parte que la app de Electron no puede hacer sola:

- **traga las combinaciones con las que el alumno se saldría del chamber** (alt+tab, alt+shift+tab, alt+F4, ctrl+shift+esc, la tecla Windows) y avisa a la app, que las reporta como actividad sospechosa;
- corre por encima del usuario del alumno, así que **no lo puede matar** ni alterar sus decisiones.

Por qué tiene que ser un servicio y no un proceso de la app: un hook de teclado de bajo nivel necesita privileges para que el alumno no pueda cerrarlo, y cualquier proceso del usuario del alumno se puede matar.

## Qué se puede bloquear y qué no

| Combinación                                  | Cómo                                           | Nota                                                                                                                 |
| -------------------------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| alt + tab, alt + shift + tab                 | hook de bajo nivel                             | Se traga la tecla.                                                                                                   |
| alt + F4                                     | hook de bajo nivel                             | Se traga la tecla.                                                                                                   |
| ctrl + shift + esc (Administrador de tareas) | hook de bajo nivel + política `DisableTaskMgr` | El hook lo traga; la política es la red de contención.                                                               |
| Tecla Windows                                | hook de bajo nivel                             | Se traga sola.                                                                                                       |
| **ctrl + alt + del**                         | **sólo política `DisableCAD`**                 | Es una "secure attention sequence" de Windows: **ninguna aplicación la puede interceptar**. La desactiva el sistema. |

## Instalación

En una consola de PowerShell **como administrador**:

```powershell
cd helper-windows
.\instalar.ps1
```

El script:

1. compila `EchoHelper.cs` con el `csc.exe` que ya viene en Windows (.NET Framework 4.x) → no hace falta instalar el SDK;
2. instala el servicio `EchoChamberHelper` (arranque automático, LocalSystem, se reinicia si se cae);
3. aplica las políticas de la máquina: `DisableCAD`, `DisableTaskMgr` y el aviso legal del sistema.

Para desinstalarlo: `.\desinstalar.ps1`.

## Cómo habla con la app

Por un **named pipe**: `\\.\pipe\echo-chamber`. La app se conecta como cliente (Node: `net.connect('\\\\.\\pipe\\echo-chamber')`) y el helper le manda una línea JSON por cada intento:

```json
{
  "tipo": "evento",
  "evento": "intento_alt_tab",
  "severidad": "critico",
  "detalle": "El alumno intento cambiar de ventana.",
  "timestamp": "2026-04-23T14:07:02Z"
}
```

Los eventos son los del catálogo de `/shared/eventos.md`.

## Lo que falta

- **Probalo en una máquina Windows real**: acá no hay Windows, así que el código está escrito pero sin ejecutar. Es el bloque que hay que validar en la laptop.
- El servicio no tiene todavía reintentos si la app no está conectada (los avisos se pierden si el pipe no tiene cliente).
- Falta aplicar desde la app las políticas de **sesión** del alumno (Administrador de tareas, cerrar la ventana con alt+F4 y el menú Ejecutar): van en `HKCU` y las aplica la propia app al arrancar (ver `src/helper/politicas.ts`).
