"""
Captura de teclas del alumno, con exclusión de foco.

El keylogger lee los eventos del teclado que produce el cliente VNC
(`xinput test`) y, en cada tecla, consulta la ventana que tiene el foco. Con
ese dato puede excluir de la captura lo que el alumno escribe en el navegador
de GitHub (SPEC 006 / ADR-011).

Por qué el foco se consulta en cada tecla y no se cachea: el cambio de foco
lo resuelve el servidor X antes de la siguiente tecla, asi que al leer el
foco justo despues de la pulsacion se obtiene la ventana en la que el alumno
escribio. En el peor caso se pierde una tecla de evidencia (la que el alumno
escribe al cambiar de ventana), nunca se captura una credencial.

Los modificadores (Shift, Ctrl, Alt, Super) se siguen con el propio flujo de
teclas: eso permite detectar combinaciones como alt+tab o ctrl+shift+esc y
saber si la letra es mayuscula.
"""
from __future__ import annotations

import os
import subprocess
import threading
import time
from dataclasses import dataclass, field
from typing import Iterator

from Xlib import X, display, error
from Xlib import XK

# Keycodes de los modificadores (layout estandar de X11).
MODIFICADORES = {
    37: 'ctrl',
    105: 'ctrl',
    50: 'shift',
    62: 'shift',
    64: 'alt',
    108: 'alt',
    133: 'super',
    134: 'super',
    66: 'caps',
}

# Teclas que no son caracteres y se anotan con nombre.
TECLAS_ESPECIALES = {
    9: 'Tab',
    22: 'BackSpace',
    23: 'Tab',
    36: 'Return',
    110: 'Home',
    111: 'Up',
    112: 'PageUp',
    113: 'Left',
    114: 'Right',
    115: 'End',
    116: 'Down',
    117: 'PageDown',
    118: 'Insert',
    119: 'Delete',
    127: 'Pause',
    135: 'Print',
    167: 'ScrollLock',
    170: 'NumLock',
    173: 'Menu',
}

# Teclas de funcion.
for _i in range(1, 13):
    TECLAS_ESPECIALES[111 + _i] = f'F{_i}'


@dataclass
class Tecla:
    tipo: str  # 'press' | 'release'
    keycode: int
    caracter: str
    ventana: int | None = None
    pid: int | None = None
    clase: str | None = None
    modificadores: tuple[str, ...] = ()

    @property
    def combinacion(self) -> str:
        """La combinacion normalizada, para clasificarla."""
        if not self.modificadores:
            return self.caracter.lower()
        return '+'.join([*sorted(self.modificadores), self.caracter.lower()])


class CapturadorTeclas:
    """Escucha el teclado del display virtual y resuelve el foco de cada tecla."""

    DISPOSITIVOS_POR_DEFECTO = ('TigerVNC keyboard', 'Virtual core XTEST keyboard')

    def __init__(
        self,
        display_name: str | None = None,
        dispositivos: tuple[str, ...] | None = None,
    ):
        self.display_name = display_name or os.environ.get('DISPLAY', ':0')
        self.display = display.Display(self.display_name)
        self.dispositivos = dispositivos or self.DISPOSITIVOS_POR_DEFECTO
        self.procesos: list[subprocess.Popen] = []
        self.cola: list[Tecla] = []
        self._mapa: dict[int, list[int]] = {}
        self._modificadores: set[int] = set()
        self._cargar_mapa()

    # -- mapa de teclas ----------------------------------------------------
    def _cargar_mapa(self) -> None:
        """Mapea keycode -> [keysym sin shift, keysym con shift, ...]."""
        minimo = self.display.display.info.min_keycode
        maximo = self.display.display.info.max_keycode
        # TigerVNC devuelve BadValue si se pide el rango completo de keycodes
        # (hasta 255), asi que se pide un rango seguro.
        for tope in (min(maximo, 138), min(maximo, 240), maximo):
            try:
                mapeo = self.display.get_keyboard_mapping(minimo, tope)
            except error.XError:
                continue
            for indice, teclas in enumerate(mapeo):
                self._mapa[minimo + indice] = list(teclas)
            break

    def _caracter(self, keycode: int, con_shift: bool) -> str:
        if keycode in MODIFICADORES:
            return ''
        if keycode in TECLAS_ESPECIALES:
            return TECLAS_ESPECIALES[keycode]
        niveles = self._mapa.get(keycode) or []
        indice = 1 if con_shift and len(niveles) > 1 else 0
        for nivel in (indice, 0):
            if nivel >= len(niveles):
                continue
            keysym = niveles[nivel]
            if not keysym:
                continue
            texto = XK.keysym_to_string(keysym)
            if texto:
                return texto
        return ''

    # -- foco ---------------------------------------------------------------
    def ventana_con_foco(self) -> int | None:
        try:
            foco = self.display.get_input_focus().focus
        except error.XError:
            return None
        return getattr(foco, 'id', None)

    def _propiedad(self, ventana: int, atom: str) -> object | None:
        try:
            recurso = self.display.create_resource_object('window', ventana)
            propiedad = recurso.get_full_property(
                self.display.intern_atom(atom), X.AnyPropertyType
            )
        except error.XError:
            return None
        return propiedad.value if propiedad else None

    def pid_de(self, ventana: int | None) -> int | None:
        if ventana is None:
            return None
        valor = self._propiedad(ventana, '_NET_WM_PID')
        try:
            return int(valor[0]) if valor else None
        except (TypeError, IndexError, ValueError):
            return None

    def clase_de(self, ventana: int | None) -> str | None:
        """La clase de la ventana (WM_CLASS). Es lo que permite distinguir la
        ventana de GitHub, que se lanza con --class=echo-github."""
        if ventana is None:
            return None
        valor = self._propiedad(ventana, 'WM_CLASS')
        if not valor:
            return None
        if isinstance(valor, (bytes, bytearray)):
            # Chromium lo escribe como un string con NUL:
            # "google-chrome (...)\x00echo-editor\x00"
            partes = [p for p in bytes(valor).split(b'\x00') if p]
            return partes[-1].decode('utf-8', 'replace') if partes else None
        partes = []
        for v in valor:
            if isinstance(v, bytes):
                partes.append(v.decode('utf-8', 'replace'))
            else:
                partes.append(str(v))
        return partes[-1] if partes else None

    # -- captura ------------------------------------------------------------
    def iniciar(self) -> None:
        """Lanza un lector por dispositivo de teclado."""
        for dispositivo in self.dispositivos:
            proceso = subprocess.Popen(
                ['xinput', 'test', dispositivo],
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                text=True,
                bufsize=1,
                env={'DISPLAY': self.display_name, 'PATH': '/usr/bin:/bin'},
            )
            self.procesos.append(proceso)
            threading.Thread(target=self._leer, args=(proceso,), daemon=True).start()

    def _leer(self, proceso: subprocess.Popen) -> None:
        assert proceso.stdout
        for linea in proceso.stdout:
            tecla = self._parsear(linea)
            if tecla:
                self.cola.append(tecla)

    def _parsear(self, linea: str) -> Tecla | None:
        partes = linea.split()
        if len(partes) < 3:
            return None
        tipo = partes[0]
        if tipo == 'key':
            tipo = partes[1]
            keycode = int(partes[2])
        elif tipo in ('key press', 'key release'):
            tipo = 'press' if tipo == 'key press' else 'release'
            keycode = int(partes[-1])
        else:
            return None
        if tipo not in ('press', 'release'):
            return None
        return self._construir(tipo, keycode)

    def _construir(self, tipo: str, keycode: int) -> Tecla:
        if tipo == 'press':
            self._modificadores.add(keycode)
        elif keycode in self._modificadores:
            self._modificadores.discard(keycode)

        activos = tuple(
            sorted({MODIFICADORES[c] for c in self._modificadores if c in MODIFICADORES})
        )
        con_shift = 'shift' in activos
        caracter = self._caracter(keycode, con_shift) if tipo == 'press' else ''

        ventana = self.ventana_con_foco()
        return Tecla(
            tipo=tipo,
            keycode=keycode,
            caracter=caracter,
            ventana=ventana,
            pid=self.pid_de(ventana),
            clase=self.clase_de(ventana),
            modificadores=activos,
        )

    def detener(self) -> None:
        for proceso in self.procesos:
            proceso.terminate()
            try:
                proceso.wait(timeout=2)
            except subprocess.TimeoutExpired:
                proceso.kill()
        self.procesos = []

    def iterar(self) -> Iterator[Tecla]:
        """Genera las teclas a medida que llegan."""
        if not self.procesos:
            self.iniciar()
        while True:
            if self.cola:
                yield self.cola.pop(0)
            else:
                time.sleep(0.02)

    def texto(self, tecla: Tecla) -> str:
        """Como aparece la tecla en el keylog."""
        if tecla.tipo == 'release':
            return ''
        if tecla.caracter in ('', '<>'):
            return f'<{tecla.keycode}>'
        return tecla.caracter
