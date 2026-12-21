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
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from ayuda import Cliente, arrancar_daemon, detener  # noqa: E402

PUERTO = 9313
CLASE_GITHUB = 'echo-github'
CLASE_EDITOR = 'echo-editor'


def buscar_ventana(d, clase: str):
    """Busca la ventana visible con WM_CLASS = clase."""
    from Xlib import X, error

    def recorrer(ventana):
        try:
            # Solo las ventanas visibles: Chromium tiene muchas ventanas
            # internas que no pueden recibir el foco.
            if ventana.get_attributes().map_state != X.IsViewable:
                return None
            propiedad = ventana.get_full_property(
                d.intern_atom('WM_CLASS'), X.AnyPropertyType
            )
            if propiedad and propiedad.value:
                valor = propiedad.value
                if isinstance(valor, (bytes, bytearray)):
                    partes = [p for p in bytes(valor).split(b'\x00') if p]
                    nombre = partes[-1].decode('utf-8', 'replace') if partes else ''
                else:
                    nombre = str(valor[-1])
                if nombre == clase:
                    return ventana.id
            for hijo in ventana.query_tree().children:
                encontrado = recorrer(hijo)
                if encontrado:
                    return encontrado
        except error.XError:
            return None
        return None

    return recorrer(d.screen().root)


def inyectar(d, xtest, teclas: list[int]) -> None:
    from Xlib import X

    for keycode in teclas:
        xtest.fake_input(d, X.KeyPress, keycode)
        xtest.fake_input(d, X.KeyRelease, keycode)
    d.sync()


def main() -> int:
    from Xlib import X, display
    from Xlib.ext import xtest

    d = display.Display(':1')
    ventana_github = buscar_ventana(d, CLASE_GITHUB)
    ventana_editor = buscar_ventana(d, CLASE_EDITOR)
    print(f'ventana de GitHub: {ventana_github}')
    print(f'ventana del editor: {ventana_editor}')
    if not ventana_github or not ventana_editor:
        print('FALLA: no se encontraron las ventanas')
        return 1

    daemon = arrancar_daemon(PUERTO)
    time.sleep(2)
    cliente = Cliente(PUERTO)
    errores = []
    try:
        print('── el alumno escribe en la pagina de GitHub ──')
        d.set_input_focus(
            d.create_resource_object('window', ventana_github), X.RevertToParent, X.CurrentTime
        )
        d.sync()
        time.sleep(1)
        for _ in range(3):
            inyectar(d, xtest, [43, 38, 32])
            time.sleep(0.4)
        time.sleep(2)

        en_github = [m for m in cliente.esperar(timeout=6) if m['tipo'] == 'keystrokes']
        print(f'   lotes de teclas recibidos: {len(en_github)}')

        print('── el alumno escribe en el editor ──')
        d.set_input_focus(
            d.create_resource_object('window', ventana_editor), X.RevertToParent, X.CurrentTime
        )
        d.sync()
        time.sleep(1)
        inyectar(d, xtest, [43, 38, 32])
        time.sleep(2)

        todos = [m for m in cliente.esperar(timeout=6) if m['tipo'] == 'keystrokes']
    finally:
        cliente.cerrar()
        detener(daemon)

    print()
    print('── lotes de teclas recibidos ──')
    for m in todos:
        print(f"  {m['payload']}")

    print()
    if en_github:
        errores.append(
            f'REGISTRO LO QUE NO DEBIA: {len(en_github)} lotes con lo escrito en GitHub'
        )
    if not todos:
        errores.append('no se registro nada del editor (la exclusion esta demasiado amplia)')

    if errores:
        print('FALLAS:')
        for e in errores:
            print(f'  - {e}')
        return 1

    print('OK: lo escrito en GitHub no se registra; lo escrito en el editor, si')
    return 0


if __name__ == '__main__':
    sys.exit(main())
