"""
Prueba end to end del daemon monitor.

Levanta un socket que hace de chamber, arranca el daemon, simula al alumno
(una terminal de verdad, con pty, + teclas inyectadas) y comprueba los
mensajes del contrato que llegan.

    DISPLAY=:1 python3 test_daemon.py
"""
import json
import os
import pty
import select
import socket
import subprocess
import sys
import threading
import time

from Xlib import X, display
from Xlib.ext import xtest

SOCKET = '/tmp/echo-test.sock'
LOG_COMANDOS = '/run/echo/comandos.log'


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


def inyectar(teclas: list[int]) -> None:
    d = display.Display(':1')
    for keycode in teclas:
        xtest.fake_input(d, X.KeyPress, keycode)
        xtest.fake_input(d, X.KeyRelease, keycode)
    d.sync()


def terminal_del_alumno(comandos: list[str], salida: list[str] | None = None) -> None:
    """Abre una terminal de verdad (pty) y ejecuta comandos en ella."""
    pid, fd = pty.fork()
    if pid == 0:
        # El shell tiene que ser del alumno: el hook vive en su .bashrc.
        os.setgid(1000)
        os.setuid(1000)
        os.environ['HOME'] = '/home/alumno'
        os.environ['USER'] = 'alumno'
        os.environ['LOGNAME'] = 'alumno'
        os.environ['SHELL'] = '/bin/bash'
        os.environ['ECHO_COMANDOS_LOG'] = LOG_COMANDOS
        os.environ['TERM'] = 'dumb'
        os.chdir('/home/alumno/workspace')
        os.execvp('bash', ['bash', '-i'])
    time.sleep(1)
    for comando in comandos:
        os.write(fd, comando.encode() + b'\n')
        # el clone tarda (sale a internet por el proxy)
        time.sleep(4 if 'clone' in comando else 1.2)
        # consume la salida para que la pty no se bloquee
        while select.select([fd], [], [], 0.1)[0]:
            try:
                trozo = os.read(fd, 4096)
                if salida is not None:
                    salida.append(trozo.decode('utf-8', 'replace'))
            except OSError:
                break
    os.write(fd, b'exit\n')
    time.sleep(0.5)
    try:
        os.close(fd)
    except OSError:
        pass
    os.waitpid(pid, os.WNOHANG)


def main() -> int:
    mensajes: list[dict] = []
    hilo = threading.Thread(target=servidor, args=(mensajes,), daemon=True)
    hilo.start()
    time.sleep(0.3)

    # Log de comandos limpio, para no arrastrar lo de otras corridas.
    open(LOG_COMANDOS, 'w').close()
    # Y el workspace tambien, que si no el clone falla por "ya existe".
    subprocess.run(['rm', '-rf', '/home/alumno/workspace/Hello-World'], check=False)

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

    print('── el alumno trabaja en la terminal ──')
    salida_terminal: list[str] = []
    terminal_del_alumno(
        [
            'ls -la',
            'kill 42',
            'git clone https://github.com/octocat/Hello-World.git',
        ],
        salida_terminal,
    )
    time.sleep(1.5)

    print('── el alumno teclea ──')
    inyectar([43, 32, 46, 38])  # hola
    time.sleep(2.5)

    daemon.terminate()
    try:
        salida = daemon.communicate(timeout=5)[0]
    except subprocess.TimeoutExpired:
        daemon.kill()
        salida = ''
    time.sleep(0.5)

    print()
    print('── mensajes recibidos ──')
    for m in mensajes:
        print(f"  {m['tipo']:12} {json.dumps(m['payload'], ensure_ascii=False)}")

    if '--debug' in sys.argv:
        print('── salida del daemon ──')
        print(salida[:2000])
        print('── salida de la terminal del alumno ──')
        print(''.join(salida_terminal)[-3000:])

    tipos = [m['tipo'] for m in mensajes]
    print()
    errores = []

    if 'comando' not in tipos:
        errores.append('no llego ningun mensaje de comando')
    if 'keystrokes' not in tipos:
        errores.append('no llego ningun lote de teclas')
    if not any(m['tipo'] == 'evento' for m in mensajes):
        errores.append('no llego ningun evento sospechoso')

    eventos = [m['payload']['evento'] for m in mensajes if m['tipo'] == 'evento']
    if 'intento_matar_monitor' not in eventos:
        errores.append(f'no se detecto el intento de kill (eventos: {eventos})')

    hitos = [m['payload']['hito'] for m in mensajes if m['tipo'] == 'hito']
    if 'repositorio_clonado' not in hitos:
        errores.append(f'no se detecto el hito de clone (hitos: {hitos})')

    if errores:
        print('FALLAS:')
        for e in errores:
            print(f'  - {e}')
        return 1

    print('OK: el daemon emite los mensajes del contrato')
    return 0


if __name__ == '__main__':
    sys.exit(main())
