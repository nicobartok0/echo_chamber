#!/usr/bin/env bash
# Construye la imagen del contenedor de trabajo y la exporta para distribuirla.
#
#   bash contenedor/build-image.sh              # construye
#   bash contenedor/build-image.sh --export     # construye y exporta el .tar
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMAGEN="${IMAGEN:-echo-chamber}"
TAG="${TAG:-latest}"
SALIDA="${SALIDA:-$RAIZ/release}"

cd "$RAIZ"

echo "==> construyendo $IMAGEN:$TAG"
docker build -f contenedor/Dockerfile -t "$IMAGEN:$TAG" .

if [[ "${1:-}" == "--export" ]]; then
  mkdir -p "$SALIDA"
  echo "==> exportando a $SALIDA/$IMAGEN-$TAG.tar"
  docker save "$IMAGEN:$TAG" -o "$SALIDA/$IMAGEN-$TAG.tar"
  echo "==> listo: $SALIDA/$IMAGEN-$TAG.tar"
fi
