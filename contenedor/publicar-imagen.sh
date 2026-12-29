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

log "construyendo $IMAGEN:$TAG"
cd "$RAIZ"
docker buildx build \
  --platform "$PLATAFORMA" \
  --tag "$IMAGEN:$TAG" \
  --file contenedor/Dockerfile \
  --push \
  .

log "leyendo el digest publicado"
DIGEST="$(docker buildx imagetools inspect "$IMAGEN:$TAG" --format '{{.Manifest.Digest}}')"
if [[ -z "$DIGEST" || "$DIGEST" == "<no value>" ]]; then
  echo "No se pudo leer el digest de $IMAGEN:$TAG" >&2
  exit 1
fi
log "digest: $DIGEST"

# El digest se registra en el chamber, que es quien lo verifica.
ARCHIVO="$RAIZ/src/imagen-esperada.ts"
if [[ -f "$ARCHIVO" ]]; then
  python3 - "$ARCHIVO" "$DIGEST" <<'PY'
import re
import sys

ruta, digest = sys.argv[1], sys.argv[2]
texto = open(ruta, encoding='utf-8').read()
texto = re.sub(r"export const DIGEST_ESPERADO = '.*'",
               f"export const DIGEST_ESPERADO = '{digest}'",
               texto)
open(ruta, 'w', encoding='utf-8').write(texto)
print(f"digest esperado actualizado en {ruta}")
PY
  log "no olvides commitear el cambio del digest"
fi

if [[ -n "$REGISTRO" ]]; then
  log "para bajar la imagen en la laptop: docker pull $REGISTRO/$(basename "$IMAGEN"):$TAG"
else
  log "para bajar la imagen en la laptop: docker pull $IMAGEN:$TAG"
fi
