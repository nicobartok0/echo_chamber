"""
Watcher del portapapeles.

Detecta cuando el alumno copia algo y lee el contenido. Se apoya en dos
mecanismos de X11:

  - `PropertyNotify` sobre la raiz: eldueño del portapapeles cambio, o sea
    que alguien copio (es el aviso estandar de "la seleccion CLIPBOARD cambio").
  - `SelectionNotify`: la respuesta del dueno cuando le pedimos el contenido.

Mientras la ventana de GitHub tiene el foco, el chamber no manda estos
contenidos (SPEC 006): lo decide el daemon, que ya sabe cual es la ventana
con el foco.
"""
from __future__ import annotations

import threading
import time

from Xlib import X, display, error
from Xlib.ext import xfixes
from Xlib.protocol import request

LIMITE_CARACTERES = 100_000


class WatcherPortapapeles:
    def __init__(self, display_name: str | None = None):
        self.display_name = display_name
        self.display = display.Display(display_name)
        self.clipboard = self.display.intern_atom('CLIPBOARD')
        self.destino = self.display.intern_atom('ECHO_PORTAPAPELES')
        # Ventana propia: es la que recibe el SelectionNotify con el
        # contenido que pide el dueno del portapapeles.
        raiz = self.display.screen().root
        self.ventana = raiz.create_window(
            1, 1, 1, 1, 0, self.display.screen().root_depth
        )
        self.pendientes: list[tuple[int, str]] = []
        self._bloqueo = threading.Lock()

    # -- lectura ------------------------------------------------------------
    def leer(self) -> str | None:
        """Pide el contenido del portapapeles al dueno actual."""
        d = self.display
        try:
            dueno = d.get_selection_owner(self.clipboard)
        except error.XError:
            return None
        if dueno is None:
            return None

        utf8 = d.intern_atom('UTF8_STRING')
        cadena = d.intern_atom('STRING')
        for objetivo in (utf8, cadena):
            try:
                # python-xlib no expone ConvertSelection en el Display.
                request.ConvertSelection(
                    display=d.display,
                    opcode=24,
                    requestor=self.ventana.id,
                    selection=self.clipboard,
                    target=objetivo,
                    property=self.destino,
                    time=X.CurrentTime,
                )
                d.sync()
            except error.XError:
                continue
            if self._esperar_notificacion(objetivo):
                return self._leer_propiedad(objetivo)
        return None

    def _esperar_notificacion(self, objetivo: int, timeout: float = 1.0) -> bool:
        """Espera el SelectionNotify correspondiente."""
        limite = time.time() + timeout
        while time.time() < limite:
            if not self.display.pending_events():
                time.sleep(0.01)
                continue
            evento = self.display.next_event()
            if evento.type == X.SelectionNotify:
                # Nos interesa el aviso que va dirigido a nuestra ventana.
                # Ojo: evento.requestor es un Window, no un id.
                requestor = getattr(evento.requestor, 'id', evento.requestor)
                if requestor == self.ventana.id:
                    return evento.property != X.NONE
        return False

    def _leer_propiedad(self, objetivo: int) -> str | None:
        try:
            # La propiedad se lee de nuestra ventana, que es la requestor.
            propiedad = self.ventana.get_full_property(
                self.destino, objetivo, X.AnyPropertyType
            )
        except error.XError:
            return None
        if not propiedad:
            return None
        valor = propiedad.value
        if isinstance(valor, (bytes, bytearray)):
            return bytes(valor)[:LIMITE_CARACTERES].decode('utf-8', 'replace')
        partes = []
        for v in valor:
            if isinstance(v, bytes):
                partes.append(v.decode('utf-8', 'replace'))
            else:
                partes.append(str(v))
        return ''.join(partes)[:LIMITE_CARACTERES]

    # -- deteccion ----------------------------------------------------------
    def vigilar(self, al_copiar) -> None:
        """Espera los cambios de dueno de la seleccion CLIPBOARD.

        El aviso llega por la extension XFixes: es el mecanismo estandar para
        enterarse de que alguien copio. PropertyNotify no sirve para esto.
        """
        d = self.display
        try:
            # Hay que negociar la version de XFixes antes de usarla.
            d.xfixes_query_version()
            d.sync()
            d.xfixes_select_selection_input(
                self.ventana, self.clipboard, xfixes.XFixesSetSelectionOwnerNotifyMask
            )
        except (error.XError, AttributeError) as e:
            print(f'[daemon] no se pudo activar XFixes: {e}', flush=True)
        d.sync()

        while True:
            if not d.pending_events():
                time.sleep(0.05)
                continue
            try:
                evento = d.next_event()
            except error.XError:
                continue
            # El aviso llega como un SetSelectionOwnerNotify de XFixes.
            # Ojo: python-xlib crea la clase del subevento en runtime, asi que
            # isinstance no sirve: se compara por nombre.
            if type(evento).__name__ != 'SetSelectionOwnerNotify':
                continue
            contenido = self.leer()
            if contenido:
                al_copiar(contenido)


def seguir(display_name: str | None, al_copiar) -> None:
    """Arranca el watcher en un hilo aparte."""
    watcher = WatcherPortapapeles(display_name)
    hilo = threading.Thread(target=watcher.vigilar, args=(al_copiar,), daemon=True)
    hilo.start()
    return hilo
