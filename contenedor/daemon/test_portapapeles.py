"""
Prueba del watcher de portapapeles y de archivos.

Se simula un "dueno" del portapapeles (como el navegador cuando el alumno
copia) y se comprueba que el daemon manda el mensaje `clipboard` del
contrato. Tambien se comprueba el mensaje `archivo`.

    DISPLAY=:1 python3 test_portapapeles.py
"""
import json
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from ayuda import Cliente, arrancar_daemon, detener  # noqa: E402
from test_portapapeles_dueno import DuenoPortapapeles  # noqa: E402

PUERTO = 9312


def main() -> int:
    daemon = arrancar_daemon(PUERTO)
    time.sleep(2)

    cliente = Cliente(PUERTO)
    errores = []
    try:
        print('── el alumno copia algo ──')
        dueno = DuenoPortapapeles('def sumar(a, b):\n    return a + b')
        dueno.tomar()
        time.sleep(2.5)

        print('── el alumno crea un archivo ──')
        # Se borra antes: si ya existe, no hay CREATE sino MODIFY.
        subprocess.run(['rm', '-f', '/home/alumno/workspace/solucion.py'], check=False)
        time.sleep(0.5)
        subprocess.run(
            ['su', 'alumno', '-c', 'echo "print(1)" > /home/alumno/workspace/solucion.py'],
            check=False,
        )
        time.sleep(2.5)

        recibidos = cliente.esperar(timeout=8)
    finally:
        cliente.cerrar()
        detener(daemon)

    print()
    print('── mensajes recibidos ──')
    for m in recibidos:
        print(f"  {m['tipo']:12} {json.dumps(m['payload'], ensure_ascii=False)[:120]}")

    print()
    portapapeles = [m for m in recibidos if m['tipo'] == 'clipboard']
    if not portapapeles:
        errores.append('no llego ningun mensaje de portapapeles')
    elif 'sumar' not in portapapeles[0]['payload']['contenido']:
        errores.append('el contenido del portapapeles no es el esperado')

    archivos = [m for m in recibidos if m['tipo'] == 'archivo']
    if not archivos:
        errores.append('no llego ningun mensaje de archivo')
    elif not any('solucion.py' in m['payload']['ruta'] for m in archivos):
        errores.append(f'no se vio el archivo creado: {archivos}')

    if errores:
        print('FALLAS:')
        for e in errores:
            print(f'  - {e}')
        return 1

    print('OK: el daemon vigila el portapapeles y los archivos')
    return 0


if __name__ == '__main__':
    sys.exit(main())
