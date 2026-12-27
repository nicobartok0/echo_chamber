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
# Puerto en el que escucha el daemon monitor, dentro del contenedor. El
# chamber se conecta desde el host, asi que hay que dejar salir las respuestas
# del daemon (o el puerto publicado no sirve para nada).
PUERTO_PUENTE="${ECHO_PUERTE:-9300}"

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
  log "aplicando DROP por defecto en la salida"
  iptables -P OUTPUT DROP
  iptables -F OUTPUT

  # Las respuestas a lo que ya estaba conectado: sin esto, el contenedor no
  # puede ni contestar un SYN (el SYN-ACK no pertenece a ningun proceso).
  iptables -A OUTPUT -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT

  # El loopback siempre: el proxy vive en 127.0.0.1.
  iptables -A OUTPUT -o lo -j ACCEPT

  # El proxy (squid corre como usuario "proxy") es la unica salida.
  iptables -A OUTPUT -m owner --uid-owner "$USUARIO_PROXY" -j ACCEPT

  # El puente con el chamber: el daemon escucha en $PUERTO_PUENTE y el
  # chamber se conecta desde el host. Sin esto, el contenedor contesta al
  # puerto publicado pero las respuestas se pierden en el DROP.
  iptables -A OUTPUT -p tcp --sport "$PUERTO_PUENTE" -j ACCEPT
  iptables -A OUTPUT -p tcp --dport "$PUERTO_PUENTE" -j ACCEPT

  # El loopback entra siempre (el proxy y el propio websockify se conectan
  # por ahi).
  iptables -A INPUT -i lo -j ACCEPT

  # El display del contenedor (VNC) solo se alcanza desde el gateway del
  # host: asi ningun otro contenedor de la red puede mirar la pantalla.
  gateway="$(ip route | awk '/^default/ {print $3; exit}')"
  if [[ -n "$gateway" ]]; then
    iptables -A INPUT -p tcp --dport 5901 -s "$gateway" -j ACCEPT
    iptables -A INPUT -p tcp --dport 5901 -j DROP
    log "el display (VNC) solo se alcanza desde $gateway"
  fi

  # SSH contra GitHub: el alumno puede usar git@github.com:...
  for rango in "${RANGOS_SSH_GITHUB[@]}"; do
    iptables -A OUTPUT -p tcp --dport 22 -d "$rango" -j ACCEPT
  done

  log "el proxy es la unica salida (uid $USUARIO_PROXY, puerto $PUERTO_PROXY)"
  log "puente con el chamber abierto en el puerto $PUERTO_PUENTE"
  log "SSH habilitado solo hacia los rangos de GitHub"

  # Si las reglas no se pudieron aplicar (falta NET_ADMIN), el contenedor
  # queda abierto de par en par. Es un fallo grave: hay que notarlo.
  if ! iptables -S OUTPUT >/dev/null 2>&1; then
    log "ERROR: no se pudieron leer las reglas de iptables."
    log "El contenedor se lanzo sin --cap-add=NET_ADMIN: no hay red controlada."
    return 1
  fi
  if ! iptables -S OUTPUT 2>/dev/null | grep -q '^-P OUTPUT DROP'; then
    log "ERROR: la politica de salida no es DROP."
    return 1
  fi
  log "reglas verificadas"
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
  aplicar) aplicar || exit 1 ;;
  verificar) verificar ;;
  *)
    echo "uso: allowlist.sh [aplicar|verificar]" >&2
    exit 1
    ;;
esac
