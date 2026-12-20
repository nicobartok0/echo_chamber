# ADR-006: Jerarquía de privilegios dentro del chamber

- **Estado**: Aceptada
- **Fecha**: 2026-12-19
- **Módulo principal**: echo_chamber
- **Specs relacionadas**: `001_encapsulamiento_de_entorno` (chamber), `002_monitoreo` (chamber)

## Contexto

El dominio-setting es explícito: **el alumno tiene una jerarquía menor dentro del chamber que los procesos que están corriendo para monitorearlo o verificar la sesión**.

De ahí se derivan dos requisitos de la spec 002:

- "Si un alumno intenta matar al proceso que se encarga de monitorear la sesión, no le dará permiso y el sistema lo marcará como una actividad sospechosa crítica."
- "Si un alumno decide salir de la sesión ignorando las advertencias y luego se vuelve a conectar, el monitor lo tomará como la misma sesión y le adjudicará una flag de actividad sospechosa crítica."

Es decir: el intento de matar al monitor tiene que **fallar por permisos** y además **quedar registrado**.

## Decisión

**Dos identidades dentro del contenedor:**

| Identidad | Procesos                                                         | Puede                                                                                                                             |
| --------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `root`    | daemon monitor, validador de la firma, supervisor del contenedor | Ver todo, ser root, hablar con el exterior                                                                                        |
| `alumno`  | shell, code-server, Chromium, git                                | Trabajar en su home y en el workspace. **Sin sudo, sin acceso al socket de Docker, sin `CAP_SYS_ADMIN`, sin ver procesos ajenos** |

- El daemon monitor se lanza como root **antes** de exponer el workspace al usuario alumno.
- El usuario alumno se crea sin sudo y sin grupos privilegiados; su home es un volume efímero.
- La detección del "intento de matar al monitor" combina:
  1. **el fallo de permisos**: el `kill` del alumno no puede tener éxito contra el daemon root;
  2. **la observación del comando**: el daemon ve la línea de comandos que ejecuta el alumno (`kill`, `pkill`, `killall`, `sudo`, `chmod`, `chown` sobre rutas del sistema) y lo clasifica como `intento_matar_monitor`;
  3. **la auditoría del contenedor**: revisar `/proc` y los logs del supervisor para detectar intentos que no pasaron por la terminal.
- La app Electron del host se comunica con el daemon por un **socket Unix local** montado en el contenedor, de modo que el alumno no puede inyectar mensajes en el bus del monitor.

## Alternativas consideradas

- **eBPF / auditd para auditar syscalls**: es la forma "correcta" de detectar intentos de matar procesos, pero no está disponible dentro de un contenedor Docker sobre Docker Desktop para Windows sin una configuración específica del kernel. Se descarta como mecanismo principal; queda como mejora futura.
- **AppArmor dentro del contenedor**: perfil por proceso, útil como defensa adicional, pero no portable a Docker Desktop sobre Windows.
- **Todo root dentro del contenedor (una sola identidad)**: simple, pero entonces el alumno sería root y podría matar al monitor: contradice la spec.

## Consecuencias

- La detección de "intento de matar" es **heurística y observacional**, no criptográfica: un alumno que ejecute `kill` contra un PID inexistente también genera la señal. Se acepta: el objetivo es que quede constancia y que el profesor lo vea, no una prueba forense.
- Los comandos del alumno se observan de todas formas (ver [ADR-010](010_daemon_monitor.md)), así que esta detección no requiere un mecanismo extra.
- El daemon monitor no debe escribir nunca en el workspace del alumno salvo los artefactos de sesión que le pertenecen (keylog, clipboard snapshots).
- Los intentos de privilege escalation quedan registrados y disponibles para el análisis posterior.
