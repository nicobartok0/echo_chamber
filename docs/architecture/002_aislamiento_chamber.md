# ADR-002: Aislamiento del chamber en Windows

- **Estado**: Aceptada
- **Fecha**: 2026-12-19
- **Módulo principal**: echo_chamber
- **Specs relacionadas**: `001_encapsulamiento_de_entorno` (chamber), `002_monitoreo` (chamber)

## Contexto

Las máquinas del laboratorio donde se rinde el examen son Windows. El alumno debe trabajar en un entorno cerrado y reproducible donde:

- no pueda salirse (ni alt + tab, ni alt + F4, ni el Administrador de tareas, ni llegar al sistema operativo real),
- no tenga acceso a internet salvo a GitHub,
- no pueda tocar los procesos que lo monitorean ni los que validan su entrega,
- y desde el punto de vista del profesor sea indistinguible de cualquier otra máquina del laboratorio.

La spec 001 lo describe como un "chamber: contenedor con terminal autocontenido con limitado acceso externo", y la decisión del dominio fue que **los chambers deben ser autocontenidos, como un contenedor o una máquina virtual**.

## Decisión

**El chamber corre sobre Windows y ejecuta un contenedor Linux por sesión.**

- El host Windows no le muestra nada al alumno: la app Electron es una kiosk a pantalla completa que muestra el contenido del contenedor.
- Dentro del contenedor corre todo lo que el alumno ve y hace: `code-server`, terminal con bash + git + Python, Chromium y el daemon monitor.
- El usuario del alumno dentro del contenedor **no es root** y no tiene sudo, ni acceso al socket de Docker, ni visibilidad del host (ver [ADR-006](006_jerarquia_de_privilegios.md)).
- El daemon monitor corre como **root dentro del contenedor** (ver [ADR-010](010_daemon_monitor.md)).
- El home del alumno es un volumen efímero: se crea al abrir la sesión y se destruye al terminar.
- El contenedor se implementa con **Docker Desktop / WSL2 + Docker Engine** en Windows.
- Se levanta con dos flags que hacen falta:
  - `--cap-add=NET_ADMIN`: para que el contenedor pueda aplicar las reglas de iptables de la allowlist de red ([ADR-005](005_red_y_allowlist.md)).
  - `--security-opt seccomp=unconfined`: el sandbox de namespaces de Chrome está bloqueado por el perfil de seccomp de Docker por defecto. Con el sandbox SUID tampoco funciona (necesita `CAP_SYS_ADMIN`, que no queremos darle).
- Los puertos se publican **sólo en `127.0.0.1`**: en la red del laboratorio el contenedor no es alcanzable desde otra máquina.

## Alternativas consideradas

- **VM Hyper-V con Ubuntu**: aislamiento más fuerte (snapshot del disco como evidencia, hipervisor entre el alumno y el host) y snapshot nativo. Se descartó porque el arranque por sesión es mucho más lento, el consumo por equipo es alto y requiere Windows Pro en las 30 máquinas. Queda como plan B si el laboratorio no permite instalar Docker.
- **Kiosk nativo de Windows sin contenedor**: es lo más liviano de instalar (usuario restringido, políticas de Windows, firewall con allowlist). Se descartó porque el alumno ve el sistema operativo real (el requirement "entorno cerrado" se cumple peor), porque "comandos de Ubuntu" queda aproximado con Git Bash, y porque la jerarquía de privilegios queda atada a las políticas de Windows en lugar de al modelo Unix del contenedor.
- **Windows Sandbox**: efímero y sin estado entre reinicios; no sirve para una sesión de examen de horas.

## Consecuencias

- La red, los permisos y el sistema de archivos del host quedan fuera del alcance del alumno por construcción, no por configuración de una política.
- El Linux del contenedor es el entorno real del alumno: bash, `apt`, Python y las herramientas son los de verdad.
- Hay que instalar Docker Desktop (o WSL2 + Docker Engine) en las 30 máquinas del laboratorio. Se automatiza con un script (ver [ADR-009](009_distribucion_e_instalacion.md)).
- El contenedor corre con el usuario root del host detrás (Docker Desktop), así que el alumno no puede escapar del contenedor: no tiene shell en el host.
- Se pierde "snapshots del disco" como evidencia, que era una ventaja de la opción VM. La evidencia es el keylog, el log de eventos y los snapshots de portapapeles.
