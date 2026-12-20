#!/usr/bin/env bash
# Verifica que /shared/ sea identico entre echo_chamber y echo_server.
#
#   bash scripts/verificar-contrato.sh
#   CONTRATO_OTRO_REPO=/ruta/al/otro/repo bash scripts/verificar-contrato.sh
set -euo pipefail

raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
repo="$(basename "$raiz")"

otro="${CONTRATO_OTRO_REPO:-}"
if [[ -z "$otro" ]]; then
  case "$repo" in
    echo_chamber) otro="$raiz/../echo_server" ;;
    echo_server) otro="$raiz/../echo_chamber" ;;
  esac
fi

if [[ ! -d "$otro/shared" ]]; then
  echo "No se encontro el otro repo en: $otro" >&2
  echo "Indicá la ruta con CONTRATO_OTRO_REPO=/ruta/al/otro/repo" >&2
  exit 1
fi

echo "Comparando $raiz/shared con $otro/shared"
diff -r "$raiz/shared" "$otro/shared"
echo "Contrato sincronizado."
