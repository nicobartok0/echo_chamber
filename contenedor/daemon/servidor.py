"""
Servidor del daemon hacia el chamber.

El daemon ESCUCHA dentro del contenedor y el chamber se conecta desde el
host. Es al reves de lo que se suele hacer a primera vista, pero es lo unico
que funciona: si el chamber escuchara en el host, Docker no podria publicar
ese mismo puerto para el contenedor.

El puente es un puerto TCP publicado **solo en 127.0.0.1**, y ademas pide un
token en el primer mensaje: asi ningun otro contenedor de la red del
laboratorio puede conectarse a falsehood de este daemon.
"""
from __future__ import annotations

import json
import os
import socket
import threading
import time
from typing import Any

PUERTO_POR_DEFECTO = 9300
HOST_POR_DEFECTO = '0.0.0.0'


def ahora() -> str:
    return time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime()) + 'Z'


class ServidorDelChamber:
    """Escucha al chamber y le manda los mensajes del contrato."""

    def __init__(
        self,
        puerto: int | None = None,
        token: str | None = None,
        al_recibir=None,
    ):
        self.puerto = puerto or int(os.environ.get('ECHO_PUERTE', PUERTO_POR_DEFECTO))
        self.token = token if token is not None else os.environ.get('ECHO_TOKEN', '')
        # Se llama con cada mensaje que manda el chamber (por ejemplo, la
        # respuesta a una peticion de firma).
        self.al_recibir = al_recibir
        self.servidor: socket.socket | None = None
        self.cliente: socket.socket | None = None
        self.hilo: threading.Thread | None = None
        self._lock = threading.Lock()

    # -- servidor -----------------------------------------------------------
    def servir(self) -> None:
        """Arranca el servidor y acepta conexiones del chamber."""
        self.servidor = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self.servidor.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.servidor.bind((HOST_POR_DEFECTO, self.puerto))
        self.servidor.listen(4)
        print(f'[daemon] escuchando en {HOST_POR_DEFECTO}:{self.puerto}', flush=True)
        while True:
            try:
                conexion, _ = self.servidor.accept()
            except OSError:
                break
            with self._lock:
                self.cliente = conexion
            threading.Thread(target=self._atender, args=(conexion,), daemon=True).start()

    def _atender(self, conexion: socket.socket) -> None:
        conexion.settimeout(5)
        try:
            # Primer mensaje: el token.
            saludo = conexion.recv(4096).decode('utf-8', 'replace').strip()
            if self.token:
                try:
                    dato = json.loads(saludo)
                except json.JSONDecodeError:
                    dato = {}
                if dato.get('token') != self.token:
                    print('[daemon] token invalido: se cierra la conexion', flush=True)
                    conexion.close()
                    return
            conexion.settimeout(None)
            buffer = ''
            while True:
                trozo = conexion.recv(4096)
                if not trozo:
                    break
                buffer += trozo.decode('utf-8', 'replace')
                while '\n' in buffer:
                    linea, _, buffer = buffer.partition('\n')
                    if not linea.strip():
                        continue
                    print(f'[daemon] <- {linea.strip()[:200]}', flush=True)
                    if self.al_recibir is not None:
                        try:
                            self.al_recibir(json.loads(linea))
                        except (json.JSONDecodeError, ValueError):
                            pass
        except OSError:
            pass
        finally:
            with self._lock:
                if self.cliente is conexion:
                    self.cliente = None
            try:
                conexion.close()
            except OSError:
                pass

    # -- emision ------------------------------------------------------------
    def enviar(self, tipo: str, payload: dict[str, Any], sesion_id: str | None, mail: str) -> None:
        mensaje = {
            'tipo': tipo,
            'sesion_id': sesion_id,
            'mail': mail,
            'timestamp': ahora(),
            'payload': payload,
        }
        linea = (json.dumps(mensaje, ensure_ascii=False) + '\n').encode('utf-8')
        with self._lock:
            cliente = self.cliente
        if cliente is None:
            return
        try:
            cliente.sendall(linea)
        except OSError:
            with self._lock:
                if self.cliente is cliente:
                    self.cliente = None
            try:
                cliente.close()
            except OSError:
                pass

    def cerrar(self) -> None:
        if self.servidor:
            try:
                self.servidor.close()
            except OSError:
                pass
            self.servidor = None
