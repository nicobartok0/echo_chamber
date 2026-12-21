"""
Watcher de archivos: que carpetas y archivos crea el alumno.

Se apoya en inotify (Linux), que es lo que hay en el contenedor. Solo
interesan las creaciones y los movimientos: una carpeta nueva, un archivo
nuevo, un archivo que llega desde otro lado.

Se ignoran los directorios ruidosos del navegador, del editor y del sistema,
para que el log no se llene de basura.
"""
from __future__ import annotations

import ctypes
import ctypes.util
import errno
import os
import struct
import threading
import time

# Mascaras de inotify.
IN_CREATE = 0x00000100
IN_MOVED_TO = 0x00000080
IN_CLOSE_WRITE = 0x00000008

MASCARA = IN_CREATE | IN_MOVED_TO | IN_CLOSE_WRITE

# Rutas que no se reportan (ruido del navegador, del editor y del sistema).
RUIDO = (
    '/.config/',
    '/.cache/',
    '/.local/state/',
    '/.local/share/code-server/',
    '/.chrome-editor/',
    '/.chrome-github/',
    '/.config/google-chrome/',
    '/.vscode-server/',
    '/.npm/',
    '/.local/share/Trash',
)


class WatcherArchivos:
    def __init__(self, rutas: list[str] | None = None):
        self.rutas = rutas or ['/home/alumno']
        self._fd = -1
        self._watchers: dict[int, str] = {}

    def _inotify(self):
        libc_path = ctypes.util.find_library('c')
        return ctypes.CDLL(libc_path or 'libc.so.6', use_errno=True)

    def _agregar(self, ruta: str) -> None:
        libc = self._inotify()
        libc.inotify_add_watch.restype = ctypes.c_int
        libc.inotify_add_watch.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_uint32]
        descriptor = libc.inotify_add_watch(self._fd, ruta.encode(), MASCARA)
        if descriptor >= 0:
            self._watchers[descriptor] = ruta

    def _agregar_arbol(self, ruta: str) -> None:
        """inotify no es recursivo: hay que vigilar cada carpeta."""
        self._agregar(ruta)
        for raiz, directorios, _ in os.walk(ruta):
            for directorio in directorios:
                if any(m in os.path.join(raiz, directorio) for m in RUIDO):
                    continue
                self._agregar(os.path.join(raiz, directorio))

    def iniciar(self) -> bool:
        libc = self._inotify()
        libc.inotify_init1.restype = ctypes.c_int
        libc.inotify_init1.argtypes = [ctypes.c_int]

        self._fd = libc.inotify_init1(os.O_NONBLOCK | os.O_CLOEXEC)
        if self._fd < 0:
            return False
        for ruta in self.rutas:
            if os.path.isdir(ruta):
                self._agregar_arbol(ruta)
        return bool(self._watchers)

    def _leer_eventos(self) -> list[tuple[str, str]]:
        """Devuelve (ruta, tipo) de los eventos pendientes."""
        if self._fd < 0:
            return []
        try:
            datos = os.read(self._fd, 64 * 1024)
        except OSError as e:
            if e.errno in (errno.EAGAIN, errno.EWOULDBLOCK):
                return []
            return []
        eventos = []
        offset = 0
        while offset + 16 <= len(datos):
            descriptor, mascara, _, longitud = struct.unpack_from('iIII', datos, offset)
            offset += 16
            nombre = datos[offset : offset + longitud].split(b'\x00')[0].decode(
                'utf-8', 'replace'
            )
            offset += longitud
            base = self._watchers.get(descriptor)
            if not base or not nombre:
                continue
            ruta = os.path.join(base, nombre)
            if any(marcador in ruta for marcador in RUIDO):
                continue
            if mascara & (IN_CREATE | IN_MOVED_TO):
                tipo = 'carpeta' if os.path.isdir(ruta) else 'archivo'
                eventos.append((ruta, tipo))
                if tipo == 'carpeta':
                    # carpeta nueva: hay que vigilarla tambien
                    self._agregar(ruta)
        return eventos

    def vigilar(self, al_crear) -> None:
        while True:
            for ruta, tipo in self._leer_eventos():
                al_crear(ruta, tipo)
            time.sleep(0.2)


def seguir(rutas: list[str] | None, al_crear) -> None:
    """Arranca el watcher en un hilo aparte."""
    watcher = WatcherArchivos(rutas)
    if not watcher.iniciar():
        return None
    hilo = threading.Thread(target=watcher.vigilar, args=(al_crear,), daemon=True)
    hilo.start()
    return hilo
