# ADR-010: Arquitectura del daemon monitor

- **Estado**: Aceptada
- **Fecha**: 2026-12-19
- **Módulo principal**: echo_chamber
- **Specs relacionadas**: `002_monitoreo` (chamber), `003_validacion` (chamber)
- **Contrato**: `/shared/eventos.md`

## Contexto

El monitor tiene que producir, durante toda la sesión:

- **keylog**: cada tecla presionada por el alumno;
- **snapshots del portapapeles**: cada vez que el alumno copia algo;
- **log de eventos**: hitos (sesión abierta, repo clonado, repo pusheado), creación de carpetas y archivos, comandos ejecutados con su desenlace, y los eventos sospechosos y críticos;
- y mandarlos **en vivo** al Echo Server.

La spec 003 exige además que los hitos de clonado y push se detecten a partir de **los comandos que ejecuta el alumno y su respuesta** ("cuando el alumno escriba `git push ...` y la respuesta sea exitosa deberá avisar del hito").

## Decisión

**El monitor es un proceso `root` dentro del contenedor, con módulos Pluggables, que se comunica con la app del chamber por un socket Unix local.**

```
contenedor
├── root
│   ├── daemon-monitor (root)
│   │   ├── keylogger        (hooks de input de X11; excluye el navegador)
│   │   ├── clipboard-watcher(selección X11 / portapapeles; excluye el navegador)
│   │   ├── command-watcher  (wrapper del shell: intercepta entrada y salida)
│   │   ├── file-watcher     (inotify sobre el workspace)
│   │   └── classifier       (reglas → hito / sospechoso / crítico)
│   └── validador           (reglas de la firma; estado de la sesión)
├── alumno (sin sudo)
│   ├── bash + git + python3
│   ├── code-server
│   └── Chromium (proxy GitHub)
└── socket unix  ← la app Electron (host) se conecta acá
```

- El **command-watcher** envuelve el shell del alumno: ve la línea de comandos y la salida. De ahí salen los hitos (`git clone` exitoso → `repositorio_clonado`; `git push` exitoso → `repositorio_pusheado`) y la clasificación de comandos sospechosos (`sudo`, `kill`, `curl` a destinos no permitidos).
- El **classifier** aplica las reglas del catálogo de `/shared/eventos.md` y decide si un evento es `sospechoso` o `crítico`.
- El daemon **no habla directamente con el Echo Server**: se comunica con la app de Electron, que es la única que habla con el exterior. Así hay un solo camino de reconexión, un solo búfer y un solo lugar donde están las credenciales.
- **El puente es un puerto TCP, no un socket Unix**: el daemon corre en Linux y la app en Windows, así que no hay un socket en común. Además el puerto va al revés de lo que se suele hacer: **el daemon escucha adentro del contenedor (9300) y la app se conecta al puerto publicado** (`127.0.0.1:<puerto> → 9300`). Si la app escuchara en el host, Docker no podría publicar ese mismo puerto para el contenedor.
- El puerto se publica **sólo en 127.0.0.1** y el daemon pide un **token** en el primer mensaje: ningún otro contenedor de la red del laboratorio puede conectarse a falsear eventos.
- La allowlist de red deja salir las respuestas del daemon en ese puerto (ver [ADR-005](005_red_y_allowlist.md)): con el `DROP` por defecto, las respuestas se perdían y el chamber no recibía nada.
- **Buffer local**: si el chamber pierde la conexión con el server, los eventos se acumulan en disco dentro del contenedor y se reenvían al reconectar. Al cerrar la sesión, el buffer se vuelca al server y se conserva un **dump local** (contenido del monitoreo + `clipboard_snapshots.txt`) que sirve de evidencia si el alumno se quedó sin internet.
- El **validador** vive en el mismo proceso root y es el único que decide si la sesión es válida y emite la firma (`sign`).

## Alternativas consideradas

- **Que el daemon hable directo con el server**: evita un salto, pero duplica la lógica de sesión, reconexión y credenciales en dos procesos, y obliga a dos búferes locales.
- **Keylogger a nivel de kernel (eBPF, auditd)**: mucho más potente, pero no disponible de forma práctica en Docker Desktop sobre Windows (ver [ADR-006](006_jerarquia_de_privilegios.md)).
- **Capturar el keylog desde la app Electron del host**: la app del host no ve las teclas que van al contenedor: sólo vería las teclas que la app recibe del SO, no las que el contenedor consume. La captura tiene que hacerse **dentro** del contenedor.

## Consecuencias

- El keylogger captura lo que el alumno escribe en el terminal y en code-server, que es justamente lo que interesa. **No captura lo que se escribe en el navegador de GitHub** (ver [SPEC 006](../specs/006_credenciales_github.md) y el ADR-011): el keylogger y el watcher de portapapeles viven dentro del contenedor, en el nivel del servidor X, que es donde se sabe qué ventana tiene el foco.
- Los hooks de X11 no capturan teclas que el contenedor consume por vías que no pasan por el servidor X (por ejemplo, una sesión TTY directa): el command-watcher cubre esa parte.
- El daemon monitor debe ser **robusto y barato**: no puede agregar latencia perceptible a la terminal del alumno.
- El buffer local es la garantía de que no se pierde evidencia si la red se cae a mitad de sesión.
- El validador y el monitor comparten proceso, pero **no comparten estado de decisión**: el validador es el único que firma, y su decisión se basa en los eventos que clasificó el monitor.
