"""
El "dueno" del portapapeles de prueba.

Se hace dueno de la seleccion CLIPBOARD, como hace el navegador cuando el
alumno copia. X11 tiene un protocolo de seleccion: el dueno tiene que
responder a los pedidos de conversion con el contenido.
"""
from __future__ import annotations

import threading
import time

from Xlib import X, display, error
from Xlib.protocol import event


class DuenoPortapapeles:
    def __init__(self, contenido: str):
        self.contenido = contenido.encode('utf-8')
        self.d = display.Display(':1')
        self.clipboard = self.d.intern_atom('CLIPBOARD')
        self.utf8 = self.d.intern_atom('UTF8_STRING')
        self.objetivos = self.d.intern_atom('TARGETS')
        self.ventana = self.d.screen().root.create_window(
            1, 1, 1, 1, 0, self.d.screen().root_depth
        )
        self.ventana.change_attributes(event_mask=X.PropertyChangeMask)

    def tomar(self) -> None:
        # python-xlib no expone SetSelectionOwner en el Display: se manda a mano.
        from Xlib.protocol import request

        request.SetSelectionOwner(
            display=self.d.display,
            opcode=22,
            window=self.ventana.id,
            selection=self.clipboard,
            time=X.CurrentTime,
        )
        self.d.sync()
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
