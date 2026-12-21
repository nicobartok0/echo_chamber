"""
Prueba del watcher de portapapeles y de archivos.

Se simula un "dueño" del portapapeles (como el navegador cuando el alumno
copia) y se comprueba que el daemon recibe el mensaje `clipboard` del
contrato. Tambien se comprueba el mensaje `archivo` cuando el alumno crea un
archivo.

    DISPLAY=:1 python3 test_portapapeles.py
"""
import json
import os
import socket
import subprocess
import sys
import threading
import time

from Xlib import X, display, error
from Xlib.protocol import event, request

SOCKET = '/tmp/echo-test-clip.sock'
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


class DuenoPortapapeles:
    """Se hace dueno de la seleccion CLIPBOARD, como hace el navegador."""

    def __init__(self, contenido: str):
        self.contenido = contenido.encode('utf-8')
        self.d = display.Display(':1')
        self.clipboard = self.d.intern_atom('CLIPBOARD')
        self.utf8 = self.d.intern_atom('UTF8_STRING')
        self.objetivos = self.d.intern_atom('TARGETS')
        self.ventana = self.d.create_resource_object(
            'window', self.d.screen().root.create_window(1, 1, 1, 1, 0, self.d.screen().root_depth)
        )
        self.ventana.change_attributes(event_mask=X.PropertyChangeMask)

    def tomar(self) -> None:
        # python-xlib no expone SetSelectionOwner en el Display: se manda a mano.
        peticion = request.SetSelectionOwner(
            display=self.d.display,
            opcode=22,
            window=self.ventana.id,
            selection=self.clipboard,
            time=X.CurrentTime,
        )
        self.d.sync()
        # El aviso de cambio lo dispara el cambio de dueno.
        threading.Thread(target=self._responder, daemon=True).start()

    def _responder(self) -> None:
        while True:
            if not self.d.pending_events():
                time.sleep(0.02)
                continue
            try:
                evento = self.d.next_event()
            except error.XError:
                continue
            if evento.type != X.SelectionRequest:
                continue
            # La propiedad se escribe en la ventana que la pide (la requestor),
            # no en la nuestra.
            if evento.target == self.objetivos:
                evento.requestor.change_property(
                    evento.property,
                    self.d.intern_atom('ATOM'),
                    32,
                    [self.d.intern_atom('TARGETS'), self.utf8, self.d.intern_atom('STRING')],
                )
            elif evento.target in (self.utf8, self.d.intern_atom('STRING')):
                evento.requestor.change_property(evento.property, evento.target, 8, self.contenido)
            else:
                evento.requestor.change_property(
                    evento.property, self.d.intern_atom('STRING'), 8, self.contenido
                )
            self.d.send_event(
                evento.requestor,
                event.SelectionNotify(
                    time=X.CurrentTime,
                    requestor=evento.requestor,
                    selection=evento.selection,
                    target=evento.target,
                    property=evento.property,
                ),
                X.NoEventMask,
            )
            self.d.flush()


def main() -> int:
    mensajes: list[dict] = []
    hilo = threading.Thread(target=servidor, args=(mensajes,), daemon=True)
    hilo.start()
    time.sleep(0.3)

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
        print(f"  {m['tipo']:12} {json.dumps(m['payload'], ensure_ascii=False)[:120]}")

    print()
    errores = []
    portapapeles = [m for m in mensajes if m['tipo'] == 'clipboard']
    if not portapapeles:
        errores.append('no llego ningun mensaje de portapapeles')
    else:
        if 'sumar' not in portapapeles[0]['payload']['contenido']:
            errores.append('el contenido del portapapeles no es el esperado')

    archivos = [m for m in mensajes if m['tipo'] == 'archivo']
    if not archivos:
        errores.append('no llego ningun mensaje de archivo')
    else:
        if not any('solucion.py' in m['payload']['ruta'] for m in archivos):
            errores.append(f'no se vio el archivo creado: {archivos}')

    if '--debug' in sys.argv:
        print('── salida del daemon ──')
        print(salida[:3000])

    if errores:
        print('FALLAS:')
        for e in errores:
            print(f'  - {e}')
        return 1

    print('OK: el daemon vigila el portapapeles y los archivos')
    return 0


if __name__ == '__main__':
    sys.exit(main())
