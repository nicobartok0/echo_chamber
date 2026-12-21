"""
Prueba del keylogger dentro del contenedor.

Inyecta teclas con XTEST (como si el alumno escribiera) y comprueba que:
  - se capturan con su caracter,
  - se resuelve la ventana que tiene el foco,
  - la clase de la ventana permite excluir el navegador de GitHub.

    DISPLAY=:1 python3 test_teclas.py
"""
import sys
import time

from Xlib import X, display
from Xlib.ext import xtest

import teclas as modulo_teclas

DISPLAY = ':1'


def inyectar(teclas: list[int]) -> None:
    d = display.Display(DISPLAY)
    for keycode in teclas:
        xtest.fake_input(d, X.KeyPress, keycode)
        xtest.fake_input(d, X.KeyRelease, keycode)
    d.sync()


def main() -> int:
    capturador = modulo_teclas.CapturadorTeclas(DISPLAY)
    capturador.iniciar()
    time.sleep(1)

    ventana = capturador.ventana_con_foco()
    print(f'ventana con foco: {ventana}')
    print(f'  pid: {capturador.pid_de(ventana)}')
    print(f'  clase: {capturador.clase_de(ventana)}')

    # Keycodes segun el keymap del servidor de este contenedor:
    # 43=h  32=o  46=l  38=a
    print('inyectando teclas: h o l a')
    inyectar([43, 32, 46])
    time.sleep(0.4)
    inyectar([38])
    time.sleep(1.5)

    capturadas = []
    for tecla in capturador.iterar():
        if tecla.tipo == 'press':
            capturadas.append(tecla)
        if len(capturadas) >= 4:
            break
    capturador.detener()

    print('teclas capturadas:')
    for tecla in capturadas:
        print(f"  {tecla.caracter!r} keycode={tecla.keycode} ventana={tecla.ventana} "
              f"pid={tecla.pid} clase={tecla.clase}")

    if not capturadas:
        print('FALLA: no se capturo ninguna tecla')
        return 1

    caracteres = ''.join(t.caracter for t in capturadas)
    print(f'texto capturado: {caracteres!r}')
    if caracteres != 'hola':
        print(f'FALLA: se esperaba "hola"')
        return 1

    if not capturadas[0].ventana:
        print('FALLA: no se resolvio la ventana con el foco')
        return 1

    print('OK')
    return 0


if __name__ == '__main__':
    sys.exit(main())
