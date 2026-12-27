#!/usr/bin/env bash
# Entrypoint del contenedor de trabajo del Echo Chamber.
#
# Levanta:
#   - el display virtual (:1) con su servidor VNC
#   - openbox como window manager (para cambiar de ventana DENTRO del chamber)
#   - code-server en :8080 (Visual Studio Code)
#   - squid en :3128, que es la UNICA salida a internet del contenedor
#   - las reglas de firewall que dejan salir solo al proxy
#   - la Chromium de GitHub y la Chromium del editor (code-server)
#   - websockify para que el host pueda ver el display por noVNC
#
# El usuario "alumno" no tiene sudo y no tiene salida propia a internet.
# El daemon monitor corre como root.
set -uo pipefail

DISPLAY_NUM="${DISPLAY_NUM:-:1}"
GEOMETRY="${GEOMETRY:-1280x800}"
CODE_SERVER_PORT="${CODE_SERVER_PORT:-8080}"
VNC_PORT="${VNC_PORT:-5901}"
NOVNC_PORT="${NOVNC_PORT:-6080}"
PROXY_PORT="${PROXY_PORT:-3128}"

PROXY_URL="http://127.0.0.1:${PROXY_PORT}"
PROXY_ENV="http_proxy=${PROXY_URL} https_proxy=${PROXY_URL} no_proxy=localhost,127.0.0.1"

log() { echo "[contenedor] $*"; }

cleanup() {
  log "apagando"
  pkill -f code-server 2>/dev/null
  pkill -f chrome 2>/dev/null
  pkill -f squid 2>/dev/null
  pkill -f Xvnc 2>/dev/null
  exit 0
}
trap cleanup SIGTERM SIGINT

export DISPLAY="$DISPLAY_NUM"

# --- display virtual + VNC -------------------------------------------------
log "display virtual $DISPLAY_NUM ($GEOMETRY) con VNC en $VNC_PORT"
Xvnc "$DISPLAY_NUM" \
  -geometry "$GEOMETRY" \
  -depth 24 \
  -securityTypes None \
  -AlwaysShared \
  -rfbport "$VNC_PORT" \
  >/tmp/xvnc.log 2>&1 &

for _ in $(seq 1 50); do
  if xdpyinfo -display "$DISPLAY_NUM" >/dev/null 2>&1; then break; fi
  sleep 0.2
done
xdpyinfo -display "$DISPLAY_NUM" >/dev/null 2>&1 || {
  log "ERROR: el display virtual no arranco"
  cat /tmp/xvnc.log
  exit 1
}

# --- window manager --------------------------------------------------------
log "openbox"
openbox >/tmp/openbox.log 2>&1 &

# --- squid: la unica salida a internet -------------------------------------
# El ruleset del auspicio (SPEC 007) se aplica antes de arrancar el proxy.
if [[ -n "${ECHO_ENDPOINTS_PERMITIDOS:-}" ]]; then
  log "aplicando el ruleset de endpoints"
  python3 /opt/echo-daemon/generar-squid.py "$ECHO_ENDPOINTS_PERMITIDOS" /etc/squid/squid.conf \
    || { log "ERROR: no se pudo generar la configuracion del proxy"; exit 1; }
fi

log "squid en :$PROXY_PORT"
squid -N -f /etc/squid/squid.conf >/tmp/squid.log 2>&1 &
tail -F /var/log/squid/access.log >>/tmp/squid.log 2>&1 &
for _ in $(seq 1 50); do
  if pgrep -x squid >/dev/null 2>&1; then break; fi
  sleep 0.2
done
if ! pgrep -x squid >/dev/null 2>&1; then
  log "ERROR: squid no arranco"
  cat /tmp/squid.log
  exit 1
fi

# --- reglas de red ---------------------------------------------------------
# Si la allowlist no se puede aplicar, el contenedor queda sin control de red:
# es un fallo grave, no se sigue.
log "aplicando la allowlist de red"
if ! allowlist.sh aplicar; then
  log "ERROR: no se pudo aplicar la allowlist de red. Saliendo."
  exit 1
fi

# --- preparacion del daemon monitor --------------------------------------
log "preparando /run/echo"
mkdir -p /run/echo
chmod 777 /run/echo
touch /run/echo/comandos.log
chmod 666 /run/echo/comandos.log
# El comando `sign` del alumno deja aca su peticion.
touch /run/echo/firma.peticion /run/echo/firma.respuesta
chmod 666 /run/echo/firma.peticion /run/echo/firma.respuesta

# --- code-server (como el alumno) -----------------------------------------
log "code-server en :$CODE_SERVER_PORT"
su alumno -c "ECHO_COMANDOS_LOG=/run/echo/comandos.log code-server \
  --bind-addr 0.0.0.0:$CODE_SERVER_PORT \
  --auth none \
  --disable-telemetry \
  --disable-update-check \
  --disable-getting-started-override \
  --user-data-dir $HOME_ALUMNO/.local/share/code-server \
  --extensions-dir $HOME_ALUMNO/.local/share/code-server/extensions" \
  >/tmp/code-server.log 2>&1 &

for _ in $(seq 1 100); do
  if curl -fsS "http://127.0.0.1:$CODE_SERVER_PORT/healthz" >/dev/null 2>&1; then break; fi
  sleep 0.2
done

# --- git del alumno: sale por el proxy ------------------------------------
su alumno -c "git config --global http.proxy '$PROXY_URL'" 2>/dev/null
su alumno -c "git config --global https.proxy '$PROXY_URL'" 2>/dev/null
su alumno -c "git config --global init.defaultBranch main" 2>/dev/null

# --- noVNC: el host ve el display por el navegador ------------------------
log "noVNC en :$NOVNC_PORT (websockify -> VNC $VNC_PORT)"
websockify --web=/usr/share/novnc "$NOVNC_PORT" "localhost:$VNC_PORT" >/tmp/websockify.log 2>&1 &

# --- Chromium de GitHub y Chromium del editor ------------------------------
# Dos instancias separadas: el daemon monitor distingue la ventana de GitHub
# por su PID, para poder EXCLUIR del monitoreo lo que se escribe ahi
# (SPEC 006 / ADR-011).
#
# Se abre primero GitHub y despues el editor, para que el alumno arranque
# con el editor en pantalla y con el foco.
log "Chromium de GitHub (sin foco)"
su alumno -c "$PROXY_ENV google-chrome --disable-dev-shm-usage \
  --proxy-server=$PROXY_URL \
  --proxy-bypass-list='127.0.0.1;localhost' \
  --user-data-dir=$HOME_ALUMNO/.chrome-github \
  --class=echo-github \
  --no-first-run --no-default-browser-check \
  --window-position=0,0 \
  'https://github.com'" >/tmp/chrome-github.log 2>&1 &

sleep 5

log "Chromium del editor (con el foco)"
su alumno -c "$PROXY_ENV google-chrome --disable-dev-shm-usage \
  --proxy-server=$PROXY_URL \
  --proxy-bypass-list='127.0.0.1;localhost' \
  --user-data-dir=$HOME_ALUMNO/.chrome-editor \
  --class=echo-editor \
  --no-first-run --no-default-browser-check \
  --start-maximized \
  --window-position=0,0 \
  'http://127.0.0.1:$CODE_SERVER_PORT'" >/tmp/chrome-editor.log 2>&1 &

sleep 4

log "contenedor listo"
log "  VNC    localhost:$VNC_PORT"
log "  noVNC  http://127.0.0.1:$NOVNC_PORT/vnc.html"
log "  editor http://127.0.0.1:$CODE_SERVER_PORT"
log "  proxy  $PROXY_URL (unica salida a internet)"

# Mantiene vivo el contenedor.
while true; do
  sleep 3600
done
