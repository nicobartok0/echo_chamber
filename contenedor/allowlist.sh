#!/usr/bin/env bash
# Control de red del contenedor del Echo Chamber.
#
# Politica: DROP por defecto y una sola salida, el proxy (squid), que es el
# unico que puede salir a internet y que solo deja pasar los dominios de
# GitHub. Ver docs/architecture/005_red_y_allowlist.md.
#
# Uso: allowlist.sh aplicar | verificar
set -uo pipefail

CADENA="echo-chamber"
PUERTO_PROXY=3128
USUARIO_PROXY="proxy"

# Rangos de GitHub para el protocolo SSH (git@github.com:...). Son rangos
# propios de GitHub, no compartidos con otros servicios.
RANGOS_SSH_GITHUB=(
  140.82.112.0/20
  140.82.113.0/20
  140.82.114.0/20
  140.82.121.0/20
  192.30.252.0/22
)

log() { echo "[allowlist] $*"; }

aplicar() {
  log "DROP por defecto en la salida"
  iptables -P OUTPUT DROP
  iptables -F OUTPUT

  # El loopback siempre: el proxy vive en 127.0.0.1.
  iptables -A OUTPUT -o lo -j ACCEPT

  # El proxy (squid corre como usuario "proxy") es la unica salida.
  iptables -A OUTPUT -m owner --uid-owner "$USUARIO_PROXY" -j ACCEPT

  # SSH contra GitHub: el alumno puede usar git@github.com:...
  for rango in "${RANGOS_SSH_GITHUB[@]}"; do
    iptables -A OUTPUT -p tcp --dport 22 -d "$rango" -j ACCEPT
  done

  log "el proxy es la unica salida (uid $USUARIO_PROXY, puerto $PUERTO_PROXY)"
  log "SSH habilitado solo hacia los rangos de GitHub"
}

verificar() {
  echo "=== reglas OUTPUT ==="
  iptables -S OUTPUT
  echo
  echo "=== proxy ==="
  if pgrep -x squid >/dev/null; then
    echo "squid corriendo"
  else
    echo "squid NO esta corriendo"
  fi
  echo
  echo "=== dominios permitidos por el proxy ==="
  grep -A 12 'acl dominios_permitidos' /etc/squid/squid.conf | grep -v '^--' | sed 's/^/  /'
}

case "${1:-aplicar}" in
  aplicar) aplicar ;;
  verificar) verificar ;;
  *)
    echo "uso: allowlist.sh [aplicar|verificar]" >&2
    exit 1
    ;;
esac
