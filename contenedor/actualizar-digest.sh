#!/usr/bin/env bash
# Anota el digest de una imagen publicada en el repositorio del chamber.
#
#   bash contenedor/actualizar-digest.sh <imagen>
#
# El chamber usa ese digest para verificar que la imagen que tiene en la
# maquina es la que se construyo desde el repositorio.
# Ver docs/specs/009_integridad_de_la_imagen.md.
set -euo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMAGEN="${1:-}"
ARCHIVO="$RAIZ/src/imagen-esperada.ts"

if [[ -z "$IMAGEN" ]]; then
  echo "uso: bash contenedor/actualizar-digest.sh <imagen>" >&2
  exit 1
fi

# El RepoDigest viene como "repo@sha256:...": hay que quedarse con el sha256.
DIGEST="$(docker image inspect --format '{{index .RepoDigests 0}}' "$IMAGEN" 2>/dev/null | head -1 | sed 's/.*@//')"
if [[ -z "$DIGEST" ]]; then
  # La imagen es local (no vino de un registry): se usa el id de la imagen.
  DIGEST="$(docker image inspect --format '{{.Id}}' "$IMAGEN" 2>/dev/null | head -1)"
fi

if [[ -z "$DIGEST" || "$DIGEST" != sha256:* ]]; then
  echo "No se pudo leer el digest de $IMAGEN" >&2
  exit 1
fi

python3 - "$ARCHIVO" "$DIGEST" <<'PY'
import re
import sys

ruta, digest = sys.argv[1], sys.argv[2]
texto = open(ruta, encoding='utf-8').read()
texto = re.sub(r"export const DIGEST_ESPERADO = '.*'",
               f"export const DIGEST_ESPERADO = '{digest}'",
               texto)
open(ruta, 'w', encoding='utf-8').write(texto)
PY

echo "digest esperado anotado: $DIGEST"
echo "  (en $ARCHIVO; no olvides commitearlo)"
