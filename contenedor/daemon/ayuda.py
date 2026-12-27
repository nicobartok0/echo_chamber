"""
Ayuda para los tests del daemon.

El daemon ESCUCHA adentro del contenedor y el chamber se conecta. Los tests
son el "chamber": se conectan al daemon, le mandan el token y leen los
mensajes.
"""
from __future__ import annotations

import json
import os
import queue
import socket
import subprocess
import sys
import threading
import time
from typing import Any

AQUI = os.path.dirname(os.path.abspath(__file__))


def arrancar_daemon(puerto: int, token: str = 'token-de-prueba') -> subprocess.Popen:
    """Arranca el daemon en segundo plano, como hace la app de Electron."""
    entorno = {
        **os.environ,
        'DISPLAY': ':1',
        'ECHO_PUERTE': str(puerto),
        'ECHO_TOKEN': token,
        'ECHO_SESION_ID': 'ses_test',
        'ECHO_MAIL': 'ana@alumnos.um.edu.ar',
    }
    return subprocess.Popen(
        [sys.executable, '-u', os.path.join(AQUI, 'monitor.py')],
        cwd=AQUI,
        env=entorno,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )


class Cliente:
    """El lado del chamber: se conecta al daemon y lee sus mensajes."""

    def __init__(self, puerto: int, token: str = 'token-de-prueba'):
        self.mensajes: queue.Queue[dict[str, Any]] = queue.Queue()
        self.sock = socket.create_connection(('127.0.0.1', puerto), timeout=5)
        self.sock.settimeout(None)
        self.sock.sendall((json.dumps({'token': token}) + '\n').encode('utf-8'))
        self.hilo = threading.Thread(target=self._leer, daemon=True)
        self.hilo.start()

    def _leer(self) -> None:
        buffer = b''
        while True:
            try:
                trozo = self.sock.recv(4096)
            except OSError:
                break
            if not trozo:
                break
            buffer += trozo
            while b'\n' in buffer:
                linea, _, buffer = buffer.partition(b'\n')
                if linea.strip():
                    self.mensajes.put(json.loads(linea.decode('utf-8')))

    def esperar(self, tipo: str | None = None, timeout: float = 15.0) -> list[dict[str, Any]]:
        """Espera a que lleguen mensajes (opcionalmente de un tipo)."""
        recibidos: list[dict[str, Any]] = []
        limite = time.time() + timeout
        while time.time() < limite:
            try:
                mensaje = self.mensajes.get(timeout=0.2)
            except queue.Empty:
                if recibidos:
                    break
                continue
            recibidos.append(mensaje)
            if tipo and mensaje.get('tipo') == tipo:
                break
        return recibidos

    def enviar(self, mensaje: dict) -> None:
        """Manda un mensaje al daemon (el chamber hablando)."""
        self.sock.sendall((json.dumps(mensaje) + '\n').encode('utf-8'))

    def cerrar(self) -> None:
        try:
            self.sock.close()
        except OSError:
            pass


def detener(proceso: subprocess.Popen) -> None:
    proceso.terminate()
    try:
        proceso.wait(timeout=5)
    except subprocess.TimeoutExpired:
        proceso.kill()
