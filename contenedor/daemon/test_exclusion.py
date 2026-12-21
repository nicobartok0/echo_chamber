"""
Prueba de la exclusion de foco (SPEC 006 / ADR-011).

Es la garantia central de privacidad: lo que el alumno escribe en la pagina de
GitHub no se registra nunca.

La prueba:
  1. pone el foco en la ventana de GitHub (WM_CLASS = echo-github),
  2. inyecta teclas,
  3. comprueba que NO llega ningun mensaje de teclas,
  4. pone el foco en el editor,
  5. comprueba que ahi si se registra.

    DISPLAY=:1 python3 test_exclusion.py
"""
import json
import os
import socket
import subprocess
import sys
import threading
import time

from Xlib import X, display, error

SOCKET = '/tmp/echo-test-excl.sock'
CLASE_GITHUB = 'echo-github'
CLASE_EDITOR = 'echo-editor'


def servidor(mensajes: list[dict]) -> None:
    if os.path.exists(SOCKET):
        os.unlink(SOCKET)
    srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    srv.bind(SOCKET)
    srv.listen(1)
    conexion, _ = srv.accept()
    with conexion:
        buffer = b''
        while True:
            trozo = conexion.recv(4096)
            if not trozo:
                break
            buffer += trozo
            while b'\n' in buffer:
                linea, _, buffer = buffer.partition(b'\n')
                if linea.strip():
                    mensajes.append(json.loads(linea.decode('utf-8')))


def buscar_ventana(d, clase: str) -> int | None:
    """Busca la ventana con WM_CLASS = clase."""
    from Xlib import Xatom

    def recorrer(ventana) -> int | None:
        try:
            # Solo las ventanas visibles: Chromium tiene muchas ventanas
            # internas que no pueden recibir el foco.
            if ventana.get_attributes().map_state != X.IsViewable:
                return None
            atom = d.intern_atom('WM_CLASS')
            propiedad = ventana.get_full_property(atom, X.AnyPropertyType)
        except error.XError:
            return None
        if propiedad and propiedad.value:
            valor = propiedad.value
            if isinstance(valor, (bytes, bytearray)):
                partes = [p for p in bytes(valor).split(b'\x00') if p]
                nombre = partes[-1].decode('utf-8', 'replace') if partes else ''
            else:
                nombre = str(valor[-1])
            if nombre == clase:
                return ventana.id
        try:
            for hijo in ventana.query_tree().children:
                encontrado = recorrer(hijo)
                if encontrado:
                    return encontrado
        except error.XError:
            pass
        return None

    return recorrer(d.screen().root)


def poner_foco(d, ventana: int) -> None:
    recurso = d.create_resource_object('window', ventana)
    d.set_input_focus(recurso, X.RevertToParent, X.CurrentTime)
    d.sync()


def inyectar(teclas: list[int]) -> None:
    d = display.Display(':1')
    for keycode in teclas:
        from Xlib.ext import xtest

        xtest.fake_input(d, X.KeyPress, keycode)
        xtest.fake_input(d, X.KeyRelease, keycode)
    d.sync()


def teclas() -> list[int]:
    # Keycodes del keymap del contenedor: 43=h  38=a  32=o
    return [43, 38, 32]


def main() -> int:
    mensajes: list[dict] = []
    hilo = threading.Thread(target=servidor, args=(mensajes,), daemon=True)
    hilo.start()
    time.sleep(0.3)

    d = display.Display(':1')
    ventana_github = buscar_ventana(d, CLASE_GITHUB)
    ventana_editor = buscar_ventana(d, CLASE_EDITOR)
    print(f'ventana de GitHub: {ventana_github}')
    print(f'ventana del editor: {ventana_editor}')
    if not ventana_github or not ventana_editor:
        print('FALLA: no se encontraron las ventanas')
        return 1

    daemon = subprocess.Popen(
        [sys.executable, '-u', 'monitor.py'],
        cwd=os.path.dirname(os.path.abspath(__file__)),
        env={
            **os.environ,
            'DISPLAY': ':1',
            'ECHO_SOCKET': SOCKET,
            'ECHO_MAIL': 'ana@alumnos.um.edu.ar',
        },
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    time.sleep(2.5)

    print('── el alumno escribe en la pagina de GitHub ──')
    poner_foco(d, ventana_github)
    time.sleep(0.8)
    for _ in range(3):
        inyectar(teclas())
        time.sleep(0.4)
    time.sleep(2.5)

    teclas_en_github = [m for m in mensajes if m['tipo'] == 'keystrokes']
    print(f'   lotes de teclas recibidos: {len(teclas_en_github)}')

    print('── el alumno escribe en el editor ──')
    poner_foco(d, ventana_editor)
    time.sleep(0.8)
    inyectar(teclas())
    time.sleep(2.5)

    daemon.terminate()
    try:
        salida = daemon.communicate(timeout=5)[0]
    except subprocess.TimeoutExpired:
        daemon.kill()
        salida = ''
    time.sleep(0.5)

    todos = [m for m in mensajes if m['tipo'] == 'keystrokes']
    print()
    print('── lotes de teclas recibidos ──')
    for m in todos:
        print(f"  {json.dumps(m['payload'], ensure_ascii=False)}")

    print()
    errores = []
    if teclas_en_github:
        errores.append(
            f'REGISTRO LO QUE NO DEBIA: {len(teclas_en_github)} lotes con lo escrito en GitHub'
        )
    if not todos:
        errores.append('no se registro nada del editor (la exclusion esta demasiado amplia)')

    if '--debug' in sys.argv:
        print('── salida del daemon ──')
        print(salida[:2000])

    if errores:
        print('FALLAS:')
        for e in errores:
            print(f'  - {e}')
        return 1

    print('OK: lo escrito en GitHub no se registra; lo escrito en el editor, si')
    return 0


if __name__ == '__main__':
    sys.exit(main())
