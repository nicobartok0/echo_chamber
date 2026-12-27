#!/usr/bin/env python3
"""
Genera la configuracion del proxy a partir de las reglas de acceso.

    python3 generar-squid.py '[{"host": "api.um.edu.ar", "prefijo_camino": "/v2"}]'

La base (GitHub) esta en la plantilla. Las reglas del profesor se agregan:
cada host con prefijo de camino habilita SOLO ese camino de ese host; el
resto del host queda bloqueado.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

PLANTILLA = Path('/opt/echo-daemon/squid-base.conf')


def reglas_de(texto: str) -> list[dict]:
    if not texto.strip():
        return []
    try:
        reglas = json.loads(texto)
    except json.JSONDecodeError as e:
        raise SystemExit(f'el ruleset no es JSON valido: {e}') from e
    if not isinstance(reglas, list):
        raise SystemExit('el ruleset tiene que ser una lista')
    return [r for r in reglas if isinstance(r, dict) and r.get('host')]


def generar(reglas: list[dict]) -> str:
    lineas = [
        '# Generado por generar-squid.py: no editar a mano.',
        '',
        'http_port 3128',
        '',
        'cache_effective_user proxy',
        'cache_effective_group proxy',
        'pid_filename /var/run/squid.pid',
        '',
        '# --- ACLs ---',
        'acl SSL_ports port 443',
        'acl Safe_ports port 80 443',
        'acl CONNECT method CONNECT',
        '',
    ]

    # Las reglas del profesor van primero: son mas especificas que la base.
    dominios_base: list[str] = []
    for indice, regla in enumerate(reglas):
        host = str(regla['host']).strip()
        prefijo = str(regla.get('prefijo_camino', '')).strip()
        lineas.append(f'acl regla_{indice} dstdomain {host}')
        if prefijo:
            lineas.append(f'acl camino_{indice} urlpath_regex ^{prefijo}')
        lineas.append('')

    # La base (GitHub) viene de la plantilla de la imagen.
    if PLANTILLA.exists():
        base = PLANTILLA.read_text(encoding='utf-8')
        for linea in base.splitlines():
            if linea.startswith('acl base_dominios dstdomain'):
                dominios_base = linea.split('dstdomain', 1)[1].split()
                break
    if not dominios_base:
        dominios_base = ['.github.com', '.githubusercontent.com', '.githubassets.com', '.github.io']

    lineas.append(f'acl base_dominios dstdomain {" ".join(dominios_base)}')
    lineas.append('')
    lineas.append('# --- Reglas ---')
    lineas.append('http_access deny !Safe_ports')
    lineas.append('http_access deny CONNECT !SSL_ports')
    for indice, regla in enumerate(reglas):
        prefijo = str(regla.get('prefijo_camino', '')).strip()
        if prefijo:
            lineas.append(f'http_access allow regla_{indice} camino_{indice}')
            lineas.append(f'http_access deny regla_{indice}')
        else:
            lineas.append(f'http_access allow regla_{indice}')
    lineas.append('http_access allow base_dominios')
    lineas.append('http_access deny all')
    lineas.append('')
    lineas.append('# --- Cache ---')
    lineas.append('cache deny all')
    lineas.append('cache_mem 8 MB')
    lineas.append('')
    lineas.append('# --- Logs ---')
    lineas.append('access_log /var/log/squid/access.log')
    lineas.append('cache_log /var/log/squid/cache.log')
    lineas.append('')
    return '\n'.join(lineas)


def main() -> int:
    texto = sys.argv[1] if len(sys.argv) > 1 else ''
    reglas = reglas_de(texto)
    salida = generar(reglas)
    destino = Path(sys.argv[2]) if len(sys.argv) > 2 else Path('/etc/squid/squid.conf')
    destino.write_text(salida, encoding='utf-8')
    print(f'{len(reglas)} regla(s) de acceso aplicadas en {destino}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
