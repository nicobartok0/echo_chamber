"""
Prueba end to end del daemon monitor.

El daemon corre dentro del contenedor y este test hace de chamber: se conecta,
manda el token y lee los mensajes.

    DISPLAY=:1 python3 test_daemon.py
"""
import json
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from ayuda import Cliente, arrancar_daemon, detener  # noqa: E402

PUERTO = 9311


def main() -> int:
    daemon = arrancar_daemon(PUERTO)
    time.sleep(2)

    cliente = Cliente(PUERTO)
    errores = []
    try:
        print('── el alumno trabaja en la terminal ──')
        terminal_del_alumno(['ls -la', 'kill 42'])
        time.sleep(1.5)

        print('── el alumno teclea ──')
        inyectar([43, 32, 46, 38])  # hola
        time.sleep(2.5)

        recibidos = cliente.esperar(timeout=8)
    finally:
        cliente.cerrar()
        detener(daemon)

    print()
    print('── mensajes recibidos ──')
    for m in recibidos:
        print(f"  {m['tipo']:12} {json.dumps(m['payload'], ensure_ascii=False)}")

    tipos = [m['tipo'] for m in recibidos]
    print()
    if 'comando' not in tipos:
        errores.append('no llego ningun mensaje de comando')
    if 'keystrokes' not in tipos:
        errores.append('no llego ningun lote de teclas')

    eventos = [m['payload']['evento'] for m in recibidos if m['tipo'] == 'evento']
    if 'intento_matar_monitor' not in eventos:
        errores.append(f'no se detecto el intento de kill (eventos: {eventos})')

    for m in recibidos:
        if m.get('sesion_id') != 'ses_test':
            errores.append(f'un mensaje vino sin sesion_id correcta: {m}')
            break

    if errores:
        print('FALLAS:')
        for e in errores:
            print(f'  - {e}')
        return 1

    print('OK: el daemon emite los mensajes del contrato')
    return 0


def terminal_del_alumno(comandos: list[str]) -> None:
    """Abre una terminal de verdad (pty) y ejecuta comandos en ella.

    Hace falta una pty de verdad: el estado de cada comando lo levanta el
    PROMPT_COMMAND, que solo corre cuando el shell muestra un prompt.
    """
    import os
    import pty
    import select

    pid, fd = pty.fork()
    if pid == 0:
        os.setgid(1000)
        os.setuid(1000)
        os.environ['HOME'] = '/home/alumno'
        os.environ['USER'] = 'alumno'
        os.environ['LOGNAME'] = 'alumno'
        os.environ['SHELL'] = '/bin/bash'
        os.environ['ECHO_COMANDOS_LOG'] = '/run/echo/comandos.log'
        os.environ['TERM'] = 'dumb'
        os.chdir('/home/alumno/workspace')
        os.execvp('bash', ['bash', '-i'])

    time.sleep(1)
    for comando in comandos:
        os.write(fd, comando.encode() + b'\n')
        time.sleep(1.2)
        while select.select([fd], [], [], 0.1)[0]:
            try:
                os.read(fd, 4096)
            except OSError:
                break
    os.write(fd, b'exit\n')
    time.sleep(0.5)
    try:
        os.close(fd)
    except OSError:
        pass
    os.waitpid(pid, os.WNOHANG)


def inyectar(teclas: list[int]) -> None:
    from Xlib import X, display
    from Xlib.ext import xtest

    d = display.Display(':1')
    for keycode in teclas:
        xtest.fake_input(d, X.KeyPress, keycode)
        xtest.fake_input(d, X.KeyRelease, keycode)
    d.sync()


if __name__ == '__main__':
    sys.exit(main())
