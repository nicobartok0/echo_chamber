#!/usr/bin/env bash
# Levanta un registry de Docker en la PC del profesor.
#
# Sirve para que las maquinas del laboratorio bajen la imagen sin internet:
# la laptop ya llega a esta PC (por eso funciona la conexion chamber <-> server).
#
#   bash contenedor/registry-local.sh            # levanta el registry
#   bash contenedor/registry-local.sh --tag     # y publica la imagen en el
#
# La laptop baja la imagen con:
#   docker pull <IP-DEL-PROFESOR>:5000/echo-chamber:latest
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PUERTO="${PUERTO:-5000}"
IMAGEN="${IMAGEN:-echo-chamber:latest}"
NOMBRE="${NOMBRE:-echo-chamber}"
CONTENEDOR="${CONTENEDOR:-echo-registry}"

log() { echo "==> $*"; }

if [[ "${1:-}" == "--tag" ]]; then
  log "publicando $IMAGEN en el registry local"
  docker tag "$IMAGEN" "localhost:$PUERTO/$NOMBRE:latest"
  docker push "localhost:$PUERTO/$NOMBRE:latest"
  bash "$RAIZ/contenedor/actualizar-digest.sh" "localhost:$PUERTO/$NOMBRE:latest"
  log "las maquinas del laboratorio pueden bajarla con:"
  log "  docker pull <IP-DEL-PROFESOR>:$PUERTO/$NOMBRE:latest"
  exit 0
fi

if docker ps --format '{{.Names}}' | grep -q "^$CONTENEDOR$"; then
  log "el registry ya esta corriendo"
else
  log "levantando el registry en el puerto $PUERTO"
  docker run -d \
    --restart always \
    --name "$CONTENEDOR" \
    -p "$PUERTO:5000" \
    -v "$RAIZ/.registry:/var/lib/registry" \
    registry:2
  sleep 3
fi

IP="$(ip -4 addr show | awk '/inet / && $2 !~ /^127\./ {split($2, a, "/"); print a[1]; exit}')"
log "registry escuchando en $IP:$PUERTO"
log "  (para que las maquinas del laboratorio lleguen, el puerto $PUERTO tiene que"
log "   estar publicado en la red, no solo en 127.0.0.1)"
log
log "proximos pasos:"
log "  1. publicar la imagen:  bash contenedor/registry-local.sh --tag"
log "  2. en la laptop:        docker pull $IP:$PUERTO/$NOMBRE:latest"
