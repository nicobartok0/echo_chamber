# ADR-011: Monitoreo con exclusión de foco (credenciales de GitHub)

- **Estado**: Aceptada
- **Fecha**: 2026-12-20
- **Módulo principal**: echo_chamber
- **Specs relacionadas**: `006_credenciales_github` (chamber), `002_monitoreo` (chamber)
- **ADRs relacionadas**: [ADR-010](010_daemon_monitor.md), [ADR-006](006_jerarquia_de_privilegios.md)

## Contexto

El alumno se autentica en GitHub dentro del chamber: hace el fork del repositorio del examen y genera su token de acceso personal. Escribe, entonces, credenciales reales en la página de GitHub.

La spec 006 exige que **el chamber nunca capture esas credenciales**: ni en el keylog, ni en los snapshots del portapapeles, ni en la pantalla que ve el profesor.

El problema es de arquitectura: **un hook de teclado de bajo nivel de Windows (`WH_KEYBOARD_LL`) no sabe a qué ventana va cada tecla**. Recibe la pulsación física antes de que Electron, el VNC client o el contenedor la направen. Para excluir "lo que se escribe en GitHub", hace falta saber **qué ventana tiene el foco**.

Ese dato existe en un solo lugar: **el servidor X dentro del contenedor**.

## Decisión

**El keylogger y el watcher del portapapeles viven dentro del contenedor, y el helper de Windows deja de capturar contenido.**

| Capa                                  | Responsabilidad                                                                                                                                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Contenedor (daemon monitor, root)** | Captura teclas (hooks de X11), snapshots del portapapeles, comandos, archivos. Aplica la exclusión de foco y la redacción de secretos.                                                                  |
| **Host Windows (helper, SYSTEM)**     | Bloquea e intercepta combinaciones del sistema operativo (`alt + tab`, `alt + F4`, `ctrl + shift + esc`, `ctrl + alt + del`, tecla Windows) y reporta los intentos. **No captura teclas ni contenido.** |

**Reglas de exclusión y redacción**

1. **Exclusión de foco**: mientras la ventana del navegador (Chromium) tiene el foco, el daemon no captura teclas, no agrega snapshots del portapapeles y el chamber no transmite frames de pantalla al profesor. Es todo o nada.
2. **Redacción por prefijo de token**: fuera del navegador, cualquier texto que contenga `ghp_`, `github_pat_`, `gho_`, `ghu_`, `ghs_` o `ghr_` se reemplaza por `[REDACTADO]` en el keylog.
3. **Prompts de secreto**: la entrada que sigue a un prompt de contraseña (`Password for 'https://github.com':`) no se registra.
4. **El foco se propaga**: el daemon informa al proceso main del chamber qué ventana tiene el foco, que a su vez (a) avisa al renderer para que muestre el aviso al alumno, (b) avisa al server para que pause el streaming de esa sesión, y (c) le indica al daemon si debe capturar.

**El alumno está informado**: el aviso de privacidad previo al login dice que lo escrito en GitHub no se registra, y al entrar al navegador el chamber muestra el aviso en pantalla.

## Alternativas consideradas

- **Hook de teclado en el host + consulta el foco al contenedor**: el helper seguiría capturando contenido que no debería, y el estado del foco llega asincrónicamente: hay una ventana de decenas de milisegundos en la que una tecla se escapa. Se descarta.
- **Excluir por dominio de red**: imposible, el tráfico va cifrado (TLS) y el contenedor no puede inspeccionarlo.
- **Enmascarar la región de la pantalla en vez de pausar el streaming**: más fiel para el profesor, pero requiere composición de video por regiones y no evita que el keylog capture las teclas. Se descarta.
- **No capturar en el navegador pero seguir capturando el portapapeles**: al copiar el token desde la página de GitHub, el snapshot lo dejaría expuesto. Se descarta: la exclusión cubre teclas, portapapeles y pantalla.
- **Capturar todo y redactar sólo los tokens con prefijo**: no alcanza para la contraseña de la cuenta ni para prompts de contraseña, y obliga a transmitir el secreto en algún momento. Se descarta.

## Consecuencias

- **El helper de Windows se simplifica**: deja de ser un keylogger y pasa a ser un bloqueador de combinaciones del sistema operativo y protector de procesos. Es una mejora de privacidad y de complejidad.
- **El contenedor es la única fuente de evidencia de contenido**, como ya planteaba el [ADR-010](010_daemon_monitor.md): un solo camino de captura, un solo búfer, un solo lugar con la lógica de privacidad.
- **El profesor pierde visibilidad durante el paso por GitHub** (fork + generación del token, unos minutos). El panel lo dice explícitamente ("pantalla en pausa: el alumno está en GitHub"), así que no es un silencio ambiguo.
- **La exclusión es binaria**: mientras el navegador tiene el foco no se registra nada, ni siquiera actividad inocua como mirar un README. Es el precio de una garantía simple y verificable.
- **La garantía es de chamber, no de la red**: un alumno que escribe credenciales en un archivo del workspace (por ejemplo, un `.env`) sigue dejándolo en un archivo visible. La exclusión protege el keylog, el portapapeles y la pantalla; no el contenido del workspace.
