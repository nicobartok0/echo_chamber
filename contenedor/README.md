# Contenedor de trabajo del Echo Chamber

La imagen del entorno donde trabaja el alumno. Todo lo que el alumno ve y hace
ocurre acá adentro: el host Windows es invisible para él.

Ver [ADR-002](../docs/architecture/002_aislamiento_chamber.md),
[ADR-003](../docs/architecture/003_entorno_de_trabajo.md),
[ADR-005](../docs/architecture/005_red_y_allowlist.md) y
[ADR-012](../docs/architecture/012_display_del_contenedor.md).

## Qué trae

| Pieza               | Detalle                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Ubuntu 24.04        | con `bash`, `git`, `python3` (3.12), `pip` y `python3-xlib`                                                         |
| code-server 4.151.0 | Visual Studio Code, con la extensión `ms-python.python` **preinstalada** (el laboratorio no tiene internet)         |
| Google Chrome 159   | el navegador restringido a GitHub, con políticas de empresa que desactivan el gestor de contraseñas y la telemetría |
| Display virtual     | `Xvnc` en `:1` con su servidor VNC, más `openbox` como window manager                                               |
| noVNC + websockify  | el host ve el display por HTTP (`:6080`)                                                                            |
| squid               | el proxy: **la única salida a internet** del contenedor, y sólo a GitHub                                            |
| iptables            | `OUTPUT DROP` por defecto: sólo sale el proxy                                                                       |

Dos instancias de Chrome, con perfiles separados:

- **editor**: maximized, muestra code-server (`:8080`). Es lo primero que ve el alumno.
- **github**: la ventana de GitHub. El daemon monitor la reconoce por su PID de
  X11 y **excluye del monitoreo** lo que se escribe en ella
  ([SPEC 006](../docs/specs/006_credenciales_github.md)).

## Construir

```bash
bash contenedor/build-image.sh            # construye la imagen
bash contenedor/build-image.sh --export   # además la exporta a release/echo-chamber-latest.tar
```

La imagen pesa ~3,4 GB. El `.tar` es lo que se lleva a las máquinas del
laboratorio, que pueden no tener internet.

## Verificar

```bash
bash contenedor/test-imagen.sh
```

Levanta el contenedor y comprueba:

- el display virtual, el VNC y el noVNC,
- code-server y la extensión de Python,
- `python3`, `git` y Chrome,
- que el usuario `alumno` no tiene sudo ni puede escribir fuera de su home,
- **la allowlist de red**: GitHub se alcanza, `chatgpt.com`, `claude.ai`,
  `api.openai.com`, `example.com` y `google.com` no,
- y que el alumno **no tiene salida propia**: si desactiva el proxy, el firewall
  lo bloquea igual.

## Cómo lo levanta la app

```bash
docker run -d --name echo-chamber-sesion \
  --cap-add=NET_ADMIN \              # para las reglas de iptables
  --security-opt seccomp=unconfined \ # para el sandbox de namespaces de Chrome
  -p 127.0.0.1:9300:9300 \           # el puente con el daemon monitor
  -p 127.0.0.1:5901:5901 \
  -p 127.0.0.1:6080:6080 \
  -p 127.0.0.1:8080:8080 \
  echo-chamber:latest
```

Los puertos se publican **sólo en 127.0.0.1**: en la red del laboratorio el
contenedor no es alcanzable desde otra máquina.

**El puerto del daemon (9300) es fijo**: es el que la allowlist de red deja
salir. El puerto del host puede ser otro (la app lo publica).

## Archivos

| Archivo              | Qué es                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------- |
| `Dockerfile`         | La imagen.                                                                              |
| `entrypoint.sh`      | Levanta display, WM, squid, firewall, code-server y las dos Chrome.                     |
| `allowlist.sh`       | Aplica (y verifica) las reglas de iptables.                                             |
| `squid.conf`         | La allowlist de dominios. **Es el único lugar donde se tocan los dominios permitidos.** |
| `chrome-policy.json` | Políticas de Chrome gestionadas.                                                        |
| `test-imagen.sh`     | La verificación.                                                                        |
| `build-image.sh`     | Build y export.                                                                         |
