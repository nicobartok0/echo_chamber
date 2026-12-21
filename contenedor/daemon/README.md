# Daemon monitor del Echo Chamber

Vive **dentro del contenedor**, como root, y es el único proceso que observa
al alumno. Le habla a la app de Electron por un socket Unix; la app es la que
habla con el Echo Server ([ADR-010](../../docs/architecture/010_daemon_monitor.md)).

Está escrito en Python porque el contenedor ya lo trae y porque la librerías
estándar resuelven justo lo que hace falta: `pty` para la terminal,
`python-xlib` para X11 e `inotify` (vía `ctypes`) para los archivos.

## Módulos

| Archivo           | Qué hace                                                                                           |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| `monitor.py`      | El daemon. Junta todo y emite los mensajes del contrato.                                           |
| `teclas.py`       | Captura el teclado (`xinput test`) y resuelve la ventana con el foco de cada tecla.                |
| `portapapeles.py` | Detecta las copias (XFixes) y lee el contenido del portapapeles.                                   |
| `comandos.py`     | Sigue el log de comandos del shell y arma los hitos.                                               |
| `archivos.py`     | Detecta las carpetas y archivos que crea el alumno (inotify).                                      |
| `reglas.py`       | Qué es sospechoso, qué es crítico y qué se redacta. Es el espejo de `src/monitor/clasificador.ts`. |
| `bashrc-echo.sh`  | El hook que el shell del alumno usa para anotar cada comando.                                      |

## Reglas de privacidad ([SPEC 006](../../docs/specs/006_credenciales_github.md))

- **Lo que el alumno escribe en la ventana de GitHub no se registra nunca.**
  Se detecta por la clase de la ventana con el foco (`WM_CLASS` = `echo-github`),
  que es como se lanza esa ventana de Chrome.
- **Los tokens de GitHub se redactan** en el keylog (`[REDACTADO]`).
- **La respuesta a un prompt de contraseña no se registra**: después de un
  comando que puede pedir credenciales (`git clone`, `git push`, `git credential`),
  las teclas que el alumno escriba no se registran hasta el próximo Enter.
- El portapapeles tampoco se captura mientras la ventana de GitHub tiene el foco.

## Mensajes que emite

Todos en el formato del contrato (`/shared/eventos.md`):

| tipo         | cuándo                                             |
| ------------ | -------------------------------------------------- |
| `keystrokes` | Lotes de teclas capturadas.                        |
| `clipboard`  | Cada copia del alumno.                             |
| `comando`    | Cada comando de la terminal, con su resultado.     |
| `archivo`    | Cada carpeta o archivo creado.                     |
| `evento`     | Eventos sospechosos (amarillo) y críticos (rojo).  |
| `hito`       | `repositorio_clonado`, `repositorio_pusheado`, ... |

## Cómo se ejecuta

La app de Electron lo levanta al abrir la sesión:

```bash
docker exec -d \
  -e DISPLAY=:1 \
  -e ECHO_PUERTE=9300 \
  -e ECHO_TOKEN=<token> \
  -e ECHO_SESION_ID=ses_01HX \
  -e ECHO_MAIL=alumno@alumnos.um.edu.ar \
  echo-chamber-sesion python3 -u /opt/echo-daemon/monitor.py
```

**El daemon escucha y la app se conecta.** Es al revés de lo que se suele
hacer, pero es lo único que funciona: si la app escuchara en el host, Docker
no podría publicar ese mismo puerto para el contenedor.

El daemon pide un **token** en el primer mensaje: sin él cierra la conexión.
Así ningún otro contenedor de la red del laboratorio se puede conectar a
falsear eventos.

## Tests

```bash
bash contenedor/test-daemon.sh
```

Levanta un contenedor y corre:

| Test                   | Qué comprueba                                                                 |
| ---------------------- | ----------------------------------------------------------------------------- |
| `test_reglas.py`       | Las reglas de clasificación y redacción (19 tests, sin necesidad de display). |
| `test_teclas.py`       | Que se capturan las teclas, con su ventana, su PID y su clase.                |
| `test_daemon.py`       | El daemon completo: comandos, eventos, hitos y teclas por el socket.          |
| `test_portapapeles.py` | Que llega el mensaje de portapapeles y el de archivo.                         |
| `test_exclusion.py`    | **La garantía de privacidad**: lo escrito en GitHub no se registra.           |
