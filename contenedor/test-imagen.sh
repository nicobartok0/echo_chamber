#!/usr/bin/env bash
# Verifica la imagen del contenedor de trabajo.
#
#   bash contenedor/test-imagen.sh
#
# Levanta el contenedor y comprueba lo que el alumno necesita para trabajar:
# el display, code-server con la extension de Python, git, python, Chrome,
# los permisos del usuario y la allowlist de red.
set -uo pipefail

IMAGEN="${IMAGEN:-echo-chamber:latest}"
CONTENEDOR="${CONTENEDOR:-echo-chamber-test}"
RED_ALTURA=0

ok()   { echo "  OK   $*"; }
fail() { echo "  FALLA $*"; RED_ALTURA=1; }
titulo() { echo; echo "── $* ──"; }

limpiar() {
  docker rm -f "$CONTENEDOR" >/dev/null 2>&1 || true
}
trap limpiar EXIT

limpiar
echo "==> levantando $IMAGEN"
docker run -d --name "$CONTENEDOR" \
  -p 127.0.0.1:5901:5901 \
  -p 127.0.0.1:6080:6080 \
  -p 127.0.0.1:8080:8080 \
  --cap-add=NET_ADMIN \
  --security-opt seccomp=unconfined \
  "$IMAGEN" >/dev/null || { echo "no se pudo levantar el contenedor"; exit 1; }

echo "==> esperando el display y code-server"
for _ in $(seq 1 60); do
  if docker exec "$CONTENEDOR" curl -fsS http://127.0.0.1:8080/healthz >/dev/null 2>&1; then break; fi
  sleep 1
done

titulo "Display y servicios"
if docker exec "$CONTENEDOR" xdpyinfo -display :1 >/dev/null 2>&1; then
  ok "el display virtual :1 esta arriba"
else
  fail "el display virtual :1 no responde"
fi

for puerto in 5901 6080; do
  if docker exec "$CONTENEDOR" bash -c "ss -ltn | grep -q ':$puerto '"; then
    ok "el puerto $puerto esta escuchando"
  else
    fail "el puerto $puerto no escucha"
  fi
done

if docker exec "$CONTENEDOR" curl -fsS http://127.0.0.1:8080/healthz >/dev/null 2>&1; then
  ok "code-server responde en :8080"
else
  fail "code-server no responde en :8080"
fi

titulo "Herramientas del alumno"
docker exec "$CONTENEDOR" bash -lc 'python3 --version' >/dev/null 2>&1 && ok "python3 disponible" || fail "falta python3"
docker exec "$CONTENEDOR" bash -lc 'git --version' >/dev/null 2>&1 && ok "git disponible" || fail "falta git"
docker exec "$CONTENEDOR" bash -lc 'google-chrome --version' >/dev/null 2>&1 && ok "Chrome disponible" || fail "falta Chrome"

titulo "Extension de Python"
EXT=$(docker exec "$CONTENEDOR" bash -lc "ls /home/alumno/.local/share/code-server/extensions | grep -i '^ms-python.python-' || true")
if [[ -n "$EXT" ]]; then
  ok "instalada: $EXT"
else
  fail "no esta la extension ms-python.python"
fi

titulo "Permisos del usuario alumno"
if docker exec "$CONTENEDOR" su alumno -c "sudo -n true" >/dev/null 2>&1; then
  fail "el usuario alumno TIENE sudo"
else
  ok "el usuario alumno no tiene sudo"
fi
if docker exec "$CONTENEDOR" su alumno -c "touch /etc/prueba" >/dev/null 2>&1; then
  fail "el usuario alumno puede escribir en /etc"
else
  ok "el usuario alumno no puede escribir en /etc"
fi

titulo "Allowlist de red (por el proxy)"
PROXY=http://127.0.0.1:3128

# Para los permitidos importa que se ABRA el tunel, no que la pagina devuelva
# 200: la API de GitHub responde 403 a nuestro IP y eso no dice nada de la
# allowlist. Por eso se mira el codigo de respuesta y no el exito de curl.
codigo() {
  docker exec "$CONTENEDOR" curl -sS --max-time 15 --proxy "$PROXY" \
    -o /dev/null -w "%{http_code}" "$1" 2>/dev/null | tail -c 3
}

for sitio in https://github.com https://api.github.com https://codeload.github.com; do
  cod=$(codigo "$sitio")
  if [[ "$cod" != "000" ]]; then
    ok "$sitio se alcanza por el proxy (HTTP $cod)"
  else
    fail "$sitio NO se alcanza por el proxy"
  fi
done

for sitio in https://example.com https://api.openai.com https://chatgpt.com https://claude.ai https://www.google.com; do
  cod=$(codigo "$sitio")
  if [[ "$cod" == "000" ]]; then
    ok "$sitio esta bloqueado"
  else
    fail "$sitio responde (HTTP $cod): la allowlist NO lo bloqueo"
  fi
done

titulo "Sin salida propia (el alumno no puede speak por su cuenta)"
if docker exec "$CONTENEDOR" su alumno -c "curl -fsS --max-time 8 https://example.com" >/dev/null 2>&1; then
  fail "el usuario alumno tiene salida propia a internet"
else
  ok "el usuario alumno NO tiene salida propia"
fi
if docker exec "$CONTENEDOR" su alumno -c "curl -fsS --max-time 10 --proxy $PROXY https://github.com" >/dev/null 2>&1; then
  ok "el usuario alumno llega a GitHub por el proxy"
else
  fail "el usuario alumno NO puede llegar a GitHub por el proxy"
fi
if docker exec "$CONTENEDOR" su alumno -c "curl -fsS --max-time 8 --proxy $PROXY https://chatgpt.com" >/dev/null 2>&1; then
  fail "el usuario alumno llega a chatgpt.com por el proxy"
else
  ok "el proxy le bloquea chatgpt.com al alumno"
fi

titulo "Monitoreo desde el contenedor"
if docker exec "$CONTENEDOR" bash -lc "pgrep -f chrome >/dev/null"; then
  ok "hay procesos de Chrome corriendo"
else
  fail "no hay Chrome corriendo"
fi

echo
if [[ $RED_ALTURA -eq 0 ]]; then
  echo "==> TODAS LAS COMPROBACIONES OK"
else
  echo "==> HUBO FALLAS"
fi
exit $RED_ALTURA
