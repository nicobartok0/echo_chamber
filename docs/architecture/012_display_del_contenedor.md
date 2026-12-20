# ADR-012: El alumno interactúa con el contenedor a través de su display

- **Estado**: Aceptada
- **Fecha**: 2026-12-20
- **Módulo principal**: echo_chamber
- **Specs relacionadas**: `001_encapsulamiento_de_entorno` (chamber), `002_monitoreo` (chamber), `006_credenciales_github` (chamber)
- **ADRs relacionadas**: [ADR-003](003_entorno_de_trabajo.md), [ADR-007](007_pantalla_en_vivo.md), [ADR-011](011_exclusion_de_foco.md)

## Contexto

El [ADR-011](011_exclusion_de_foco.md) supone una cosa fuerte: **el keylogger tiene que saber a qué ventana va cada tecla**, para poder excluir de forma estricta lo que el alumno escribe en la página de GitHub.

Ese dato sólo existe en un lugar: **el servidor X del contenedor**. Un hook de bajo nivel de Windows no lo tiene.

De ahí sale una consecuencia incómoda: **si el editor fuera una vista web nativa del proceso de Electron (en el host), las teclas del alumno nunca entrarían al contenedor** y el keylogger del contenedor no vería nada de lo que escribe en el editor. Es decir: el monitoreo seria perfecto en el navegador y ciego justo donde el alumno hace el trabajo real.

Hay que elegir entre:

- **A. Todo dentro del display del contenedor**: el alumno teclea siempre sobre el display virtual del contenedor.
- **B. Editor embebido en el host**: code-server como webview nativo de Electron (más fluido), y el navegador de GitHub dentro del contenedor.

## Decisión

**Opción A: todo lo que el alumno toca ocurre dentro del display del contenedor.**

- El contenedor levanta un display virtual (`Xvnc` en `:1`) con su servidor VNC y `openbox` como window manager.
- Dentro de ese display viven las dos ventanas del alumno:
  - la **Chromium del editor**, maximizada, mostrando `code-server` en `:8080`;
  - la **Chromium de GitHub**, en una instancia aparte, marcada con `--class=echo-github`.
- La app de Electron es **un cliente VNC a pantalla completa** (noVNC) más la capa de avisos. No renderiza el editor: lo muestra.
- **El mismo stream** que ve el alumno es el que ve el profesor cuando pide mirar una sesión ([ADR-007](007_pantalla_en_vivo.md)): un solo stream, dos espectadores.
- El daemon monitor distingue la ventana de GitHub por su PID de X11 (`_NET_WM_PID`), que es el objetivo de la exclusión de foco.

## Alternativas consideradas

- **Opción B: editor como webview nativo en el host**: más fluido para escribir, pero las teclas no llegan al contenedor y el keylogger del contenedor no las registra. Rompe la garantía de monitoreo en el lugar donde más importa. Se descarta.
- **Híbrido: hook de teclado en el host + consulta el foco al contenedor**: el host suprime las teclas cuando el contenedor dice "el alumno está en GitHub". Funciona, pero hay una ventana de decenas de milisegundos entre el clic del alumno y el aviso de cambio de foco: no es una garantía dura. Se descarta.
- **Streaming propio (MJPEG con ffmpeg + xdotool para la entrada)**: da más control sobre la calidad y el framerate, pero es escribir un protocolo de escritorio remoto. VNC es un estandar battle-tested que ya resuelve entrada, teclado y portapapeles. Se descarta por costo.

## Consecuencias

- **El monitoreo es completo y con una sola excepción precisa**: todo lo que el alumno teclea pasa por el X del contenedor, que es donde el keylogger está y donde sabe el destino de cada tecla.
- **Latencia de escritura**: del orden de 30–80 ms en red local. Aceptable para un examen de Programación I; es el precio de la garantía.
- **La app de Electron queda como visor + capa de avisos**: la UI del chamber (login, advertencias, diálogos) es HTML del host superpuesto al canvas.
- **Costo de recursos por contenedor**: dos instancias de Chromium, code-server, X y el daemon → del orden de 1,5 GB de RAM. Como cada alumno tiene su contenedor en su propia máquina, no hay contención entre alumnos.
- **El `alt + tab` del host sigue bloqueado** (helper de Windows) y el `alt + tab` del window manager del contenedor sirve para cambiar entre el editor y GitHub: las dos cosas son distintas y ambas necesarias.
- **Revisa el ADR-003**: el editor ya no está "embebido en la kiosk" como webview, sino dentro del display del contenedor.
