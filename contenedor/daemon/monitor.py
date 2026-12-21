"""
Daemon monitor del Echo Chamber.

Vive dentro del contenedor, como root, y es el unico proceso que observa lo
que hace el alumno. Le habla a la app de Electron por un socket Unix; la app
es la que habla con el Echo Server (ADR-010).

Modulos:
  - teclas:      captura el teclado y resuelve el foco de cada tecla
  - portapapeles: lee el portapapeles cuando el alumno copia
  - comandos:    observa los comandos de la terminal
  - archivos:    observa los archivos que se crean
  - reglas:      que es sospechoso, que es critico y que se redacta

Reglas de privacidad (SPEC 006):
  - lo que el alumno escribe en la ventana de GitHub no se registra nunca
  - los tokens de GitHub se redactan en el keylog
  - la respuesta a un prompt de contraseña no se registra
"""
from __future__ import annotations

import json
import os
import signal
import socket
import sys
import threading
import time
from collections import deque
from typing import Any

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import archivos as modulo_archivos  # noqa: E402
import comandos as modulo_comandos  # noqa: E402
import portapapeles as modulo_portapapeles  # noqa: E402
import reglas  # noqa: E402
import teclas as modulo_teclas  # noqa: E402

SOCKET_POR_DEFECTO = '/run/echo/eventos.sock'
CLASE_NAVEGADOR_GITHUB = 'echo-github'
LOTE_TECLAS = 20
INTERVALO_LOTE = 1.0


def ahora() -> str:
    return time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime()) + 'Z'


class Emisor:
    """Manda mensajes del contrato al chamber por un socket Unix."""

    def __init__(self, ruta: str | None = None):
        self.ruta = ruta or os.environ.get('ECHO_SOCKET', SOCKET_POR_DEFECTO)
        self.socket: socket.socket | None = None
        self.pendientes: deque[str] = deque()
        self.cerrado = False

    def conectar(self) -> bool:
        if self.cerrado:
            return False
        try:
            s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            s.connect(self.ruta)
            self.socket = s
            print(f'[daemon] conectado a {self.ruta}', flush=True)
            return True
        except OSError:
            self.socket = None
            return False

    def desconectar(self) -> None:
        if self.socket:
            try:
                self.socket.close()
            except OSError:
                pass
            self.socket = None

    def enviar(self, mensaje: dict[str, Any]) -> None:
        linea = json.dumps(mensaje, ensure_ascii=False) + '\n'
        if self.socket is None:
            self.pendientes.append(linea)
            if len(self.pendientes) > 5000:
                self.pendientes.popleft()
            return
        try:
            self.socket.sendall(linea.encode('utf-8'))
        except OSError:
            self.desconectar()
            self.pendientes.append(linea)

    def vaciar(self) -> None:
        while self.pendientes:
            linea = self.pendientes.popleft()
            if self.socket is None:
                return
            try:
                self.socket.sendall(linea.encode('utf-8'))
            except OSError:
                self.desconectar()
                self.pendientes.append(linea)
                return

    def mensaje(self, tipo: str, payload: dict[str, Any], sesion_id: str | None, mail: str) -> None:
        self.enviar(
            {
                'tipo': tipo,
                'sesion_id': sesion_id,
                'mail': mail,
                'timestamp': ahora(),
                'payload': payload,
            }
        )


class Monitor:
    def __init__(self, sesion_id: str | None = None, mail: str = ''):
        self.sesion_id = sesion_id
        self.mail = mail
        self.emisor = Emisor()
        self.capturador = modulo_teclas.CapturadorTeclas()
        self.lote: list[str] = []
        self.ultimo_envio = time.time()
        self.tramos_excluidos: list[dict[str, Any]] = []
        self._excluido_desde: float | None = None

    # -- exclusion ----------------------------------------------------------
    def esta_excluido(self, tecla: modulo_teclas.Tecla) -> bool:
        """La ventana de GitHub no se captura nunca."""
        return tecla.clase == CLASE_NAVEGADOR_GITHUB

    def _marcar_tramo(self, inicio: float, fin: float) -> None:
        self.tramos_excluidos.append(
            {'inicio': time.strftime('%H:%M:%S', time.localtime(inicio)), 'fin': time.strftime('%H:%M:%S', time.localtime(fin))}
        )

    # -- teclas -------------------------------------------------------------
    def manejar_tecla(self, tecla: modulo_teclas.Tecla) -> None:
        if self.esta_excluido(tecla):
            if self._excluido_desde is None:
                self._excluido_desde = time.time()
            return

        if self._excluido_desde is not None:
            self._marcar_tramo(self._excluido_desde, time.time())
            self._excluido_desde = None

        if tecla.tipo != 'press':
            return

        # Combinaciones sospechosas (alt+tab, ctrl+shift+esc, ...).
        if tecla.modificadores:
            evento = reglas.clasificar_combinacion([*tecla.modificadores, tecla.caracter])
            if evento:
                self.emisor.mensaje(
                    'evento',
                    {
                        'evento': evento.evento,
                        'severidad': evento.severidad,
                        'detalle': evento.detalle,
                    },
                    self.sesion_id,
                    self.mail,
                )

        texto = self.capturador.texto(tecla)
        if not texto:
            return
        self.lote.append(texto)

    def enviar_lote(self) -> None:
        if not self.lote:
            return
        lote = ''.join(self.lote)
        self.lote = []
        self.emisor.mensaje(
            'keystrokes',
            {'teclas': reglas.redactar(lote)},
            self.sesion_id,
            self.mail,
        )

    # -- portapapeles --------------------------------------------------------
    def _foco_es_github(self) -> bool:
        """True si la ventana con el foco es la de GitHub."""
        ventana = self.capturador.ventana_con_foco()
        return self.capturador.clase_de(ventana) == CLASE_NAVEGADOR_GITHUB

    def _al_copiar(self, contenido: str) -> None:
        if self._foco_es_github():
            # Copia hecha desde la pagina de GitHub: no se registra.
            return
        self.emisor.mensaje(
            'clipboard',
            {'contenido': reglas.redactar(contenido)},
            self.sesion_id,
            self.mail,
        )

    # -- archivos ------------------------------------------------------------
    def _al_crear_archivo(self, ruta: str, tipo: str) -> None:
        self.emisor.mensaje(
            'archivo',
            {'ruta': ruta, 'tipo': tipo},
            self.sesion_id,
            self.mail,
        )

    # -- comandos -----------------------------------------------------------
    def _seguir_comandos(self) -> None:
        """Sigue el log de comandos del shell del alumno."""

        def avisar(tipo: str, payload: dict[str, Any]) -> None:
            self.emisor.mensaje(tipo, payload, self.sesion_id, self.mail)

        modulo_comandos.seguir(modulo_comandos.RUTA_LOG_POR_DEFECTO, avisar)

    # -- ciclo --------------------------------------------------------------
    def correr(self) -> None:
        print('[daemon] iniciando monitor', flush=True)
        while not self.emisor.conectar():
            time.sleep(1)
        self.capturador.iniciar()
        print('[daemon] capturando teclado', flush=True)
        threading.Thread(target=self._seguir_comandos, daemon=True).start()
        print('[daemon] siguiendo comandos', flush=True)
        modulo_portapapeles.seguir(self.capturador.display_name, self._al_copiar)
        modulo_archivos.seguir(['/home/alumno'], self._al_crear_archivo)
        print('[daemon] vigilando portapapeles y archivos', flush=True)

        for tecla in self.capturador.iterar():
            self.manejar_tecla(tecla)
            ahora_t = time.time()
            if ahora_t - self.ultimo_envio >= INTERVALO_LOTE:
                self.enviar_lote()
                self.emisor.vaciar()
                self.ultimo_envio = ahora_t

    def detener(self) -> None:
        self.enviar_lote()
        self.capturador.detener()
        self.emisor.desconectar()


def main() -> int:
    sesion_id = os.environ.get('ECHO_SESION_ID') or None
    mail = os.environ.get('ECHO_MAIL', '')
    monitor = Monitor(sesion_id, mail)

    def salir(_senal, _marco) -> None:
        monitor.detener()
        sys.exit(0)

    signal.signal(signal.SIGTERM, salir)
    signal.signal(signal.SIGINT, salir)
    try:
        monitor.correr()
    except KeyboardInterrupt:
        pass
    finally:
        monitor.detener()
    return 0


if __name__ == '__main__':
    sys.exit(main())
