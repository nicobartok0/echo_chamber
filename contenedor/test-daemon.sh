#!/usr/bin/env bash
# Corre los tests del daemon monitor dentro de un contenedor.
#
#   bash contenedor/test-daemon.sh
set -uo pipefail

IMAGEN="${IMAGEN:-echo-chamber:latest}"
CONTENEDOR="${CONTENEDOR:-echo-daemon-test}"
RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

limpiar() {
  docker rm -f "$CONTENEDOR" >/dev/null 2>&1 || true
}
trap limpiar EXIT

limpiar
echo "==> levantando $IMAGEN"
docker run -d --name "$CONTENEDOR" \
  --cap-add=NET_ADMIN \
  --security-opt seccomp=unconfined \
  "$IMAGEN" >/dev/null || { echo "no se pudo levantar el contenedor"; exit 1; }

echo "==> esperando el display"
for _ in $(seq 1 60); do
  if docker exec "$CONTENEDOR" bash -c 'xdpyinfo -display :1 >/dev/null 2>&1'; then
    break
  fi
  sleep 1
done

docker cp "$RAIZ/contenedor/daemon/." "$CONTENEDOR:/opt/echo-daemon/" >/dev/null

fallas=0
for test in \
  'python3 -m unittest test_reglas' \
  'python3 test_teclas.py' \
  'python3 test_daemon.py' \
  'python3 test_portapapeles.py' \
  'python3 test_exclusion.py' \
  'python3 test_sign.py'; do
  echo
  echo "==> $test"
  if ! docker exec -w /opt/echo-daemon -e DISPLAY=:1 "$CONTENEDOR" bash -c "$test"; then
    fallas=$((fallas + 1))
  fi
done

echo
if [[ $fallas -eq 0 ]]; then
  echo "==> TODOS LOS TESTS DEL DAEMON OK"
  exit 0
fi
echo "==> $fallas test(s) fallaron"
exit 1
