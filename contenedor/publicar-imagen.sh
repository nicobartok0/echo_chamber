#!/usr/bin/env bash
# Construye la imagen del chamber y la publica en un registry.
#
#   bash contenedor/publicar-imagen.sh                      # GHCR
#   REGISTRO=192.168.10.47:5000 bash contenedor/publicar-imagen.sh   # registry local
#
# Despues de publicar, actualiza el digest esperado en el repositorio
# (src/imagen-esperada.ts del chamber), que es lo que usa el chamber para
# verificar que la imagen no fue editada.
# Ver docs/specs/009_integridad_de_la_imagen.md.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMAGEN="${IMAGEN:-ghcr.io/nicobartok0/echo-chamber}"
TAG="${TAG:-latest}"
PLATAFORMA="${PLATAFORMA:-linux/amd64}"
REGISTRO="${REGISTRO:-}"

log() { echo "==> $*"; }

cd "$RAIZ"

# buildx sabe publicar directamente al registry; si no esta, se construye y
# despues se sube con docker push.
if docker buildx version >/dev/null 2>&1; then
  log "construyendo y publicando $IMAGEN:$TAG (buildx)"
  docker buildx build \
    --platform "$PLATAFORMA" \
    --tag "$IMAGEN:$TAG" \
    --file contenedor/Dockerfile \
    --push \
    .
else
  log "docker buildx no esta: se construye con docker build y se sube con docker push"
  docker build \
    --tag "$IMAGEN:$TAG" \
    --file contenedor/Dockerfile \
    .
  log "publicando $IMAGEN:$TAG"
  docker push "$IMAGEN:$TAG"
fi

log "leyendo el digest publicado"
if docker buildx version >/dev/null 2>&1; then
  DIGEST="$(docker buildx imagetools inspect "$IMAGEN:$TAG" --format '{{.Manifest.Digest}}' 2>/dev/null || true)"
else
  DIGEST="$(docker image inspect --format '{{index .RepoDigests 0}}' "$IMAGEN:$TAG" 2>/dev/null | head -1 | sed 's/.*@//')"
fi

if [[ -z "$DIGEST" || "$DIGEST" != sha256:* ]]; then
  echo "No se pudo leer el digest de $IMAGEN:$TAG" >&2
  exit 1
fi
log "digest: $DIGEST"

bash "$RAIZ/contenedor/actualizar-digest.sh" "$IMAGEN:$TAG"

if [[ -n "$REGISTRO" ]]; then
  log "para bajar la imagen en la laptop: docker pull $REGISTRO/$(basename "$IMAGEN"):$TAG"
else
  log "para bajar la imagen en la laptop: docker pull $IMAGEN:$TAG"
fi
