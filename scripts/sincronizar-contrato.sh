#!/usr/bin/env bash
# Copia /shared/ del repo hermano al actual.
#
# El contrato vive replicado en los dos repos: este script evita que se
# desincronicen. La CI de ambos repos verifica que sigan siendo identicos.
#
#   bash scripts/sincronizar-contrato.sh            # copia del hermano
#   bash scripts/sincronizar-contrato.sh --origen X  # copia de otra ruta
set -euo pipefail

raiz="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
repo="$(basename "$raiz")"

origen="${1:-}"
if [[ "$origen" == "--origen" ]]; then
  origen="${2:-}"
fi
if [[ -z "$origen" ]]; then
  case "$repo" in
    echo_chamber) origen="$raiz/../echo_server" ;;
    echo_server) origen="$raiz/../echo_chamber" ;;
    *) echo "No se sabe el repo hermano de $repo" >&2; exit 1 ;;
  esac
fi

if [[ ! -d "$origen/shared" ]]; then
  echo "No encontre $origen/shared" >&2
  exit 1
fi

echo "==> Copiando $origen/shared a $raiz/shared"
rm -rf "$raiz/shared"
cp -r "$origen/shared" "$raiz/shared"

cd "$raiz"
node shared/scripts/generar-tipos.mjs
bash scripts/verificar-contrato.sh
echo "==> Listo. Revisá los cambios y commiteá."
