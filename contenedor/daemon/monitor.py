"""
Daemon monitor del Echo Chamber.

Vive dentro del contenedor, como root, y es el unico proceso que observa lo
que hace el alumno. El chamber se conecta a el por un puerto TCP publicado
solo en el localhost del host (ver `servidor.py`).

Modulos:
  - teclas:      captura el teclado y resuelve el foco de cada tecla
  - portapapeles: lee el portapapeles cuando el alumno copia
  - comandos:    observa los comandos de la terminal
  - archivos:    observa los archivos que se crean
  - reglas:      que es sospechoso, que es critico y que se redacta

Reglas de privacidad (SPEC 006):
  - lo que el alumno escribe en la pagina de GitHub no se registra nunca
  - los tokens de GitHub se redactan en el keylog
  - la respuesta a un prompt de contrasena no se registra
"""
from __future__ import annotations

import json
import os
import signal
import sys
import threading
import time
from typing import Any

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import archivos as modulo_archivos  # noqa: E402
import comandos as modulo_comandos  # noqa: E402
import portapapeles as modulo_portapapeles  # noqa: E402
import reglas  # noqa: E402
import teclas as modulo_teclas  # noqa: E402
from servidor import ServidorDelChamber  # noqa: E402

CLASE_NAVEGADOR_GITHUB = 'echo-github'
INTERVALO_LOTE = 1.0
# Archivos por donde el comando `sign` pide la firma y recibe la respuesta.
RUTA_PETICION = os.environ.get('ECHO_FIRMA_PETICION', '/run/echo/firma.peticion')
RUTA_RESPUESTA = os.environ.get('ECHO_FIRMA_RESPUESTA', '/run/echo/firma.respuesta')


class Monitor:
    def __init__(self, sesion_id: str | None = None, mail: str = ''):
        self.sesion_id = sesion_id
        self.mail = mail
        self.servidor = ServidorDelChamber()
        self.capturador = modulo_teclas.CapturadorTeclas()
        self.lote: list[str] = []
        self.ultimo_envio = time.time()
        self.tramos_excluidos: list[dict[str, Any]] = []
        self._excluido_desde: float | None = None
        self.servidor.al_recibir = self._al_recibir_del_chamber

    # -- exclusion ----------------------------------------------------------
    def esta_excluido(self, tecla: modulo_teclas.Tecla) -> bool:
        """La ventana de GitHub no se captura nunca."""
        return tecla.clase == CLASE_NAVEGADOR_GITHUB

    def _marcar_tramo(self, inicio: float, fin: float) -> None:
        self.tramos_excluidos.append(
            {
                'inicio': time.strftime('%H:%M:%S', time.localtime(inicio)),
                'fin': time.strftime('%H:%M:%S', time.localtime(fin)),
            }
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
                self.servidor.enviar(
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
        self.servidor.enviar(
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
        self.servidor.enviar(
            'clipboard',
            {'contenido': reglas.redactar(contenido)},
            self.sesion_id,
            self.mail,
        )

    # -- archivos ------------------------------------------------------------
    def _al_crear_archivo(self, ruta: str, tipo: str) -> None:
        self.servidor.enviar('archivo', {'ruta': ruta, 'tipo': tipo}, self.sesion_id, self.mail)

    # -- la firma -----------------------------------------------------------
    def _al_recibir_del_chamber(self, mensaje: dict[str, Any]) -> None:
        """El chamber responde a una peticion de firma."""
        if mensaje.get('tipo') != 'respuesta_firma':
            return
        payload = mensaje.get('payload') or {}
        id_ = str(payload.get('id', ''))
        repositorio = str(payload.get('repositorio', ''))
        validado = bool(payload.get('validado'))
        motivo = payload.get('motivo') or ''
        try:
            with open(RUTA_RESPUESTA, 'w', encoding='utf-8') as archivo:
                archivo.write(f'{id_}\t{repositorio}\t{str(validado).lower()}\t{motivo}\n')
        except OSError as e:
            print(f'[daemon] no se pudo escribir la respuesta de la firma: {e}', flush=True)

    def _seguir_peticiones_de_firma(self) -> None:
        """Mira el archivo donde el comando `sign` deja su peticion."""
        vistas: set[str] = set()
        while True:
            try:
                with open(RUTA_PETICION, 'r', encoding='utf-8') as archivo:
                    for linea in archivo.read().splitlines():
                        if not linea.strip():
                            continue
                        id_, _, repositorio = linea.partition('\t')
                        if not repositorio or id_ in vistas:
                            continue
                        vistas.add(id_)
                        self.servidor.enviar(
                            'peticion_firma',
                            {'id': id_, 'repositorio': repositorio},
                            self.sesion_id,
                            self.mail,
                        )
                        print(f'[daemon] peticion de firma: {repositorio}', flush=True)
            except OSError:
                pass
            time.sleep(0.2)

    # -- comandos -----------------------------------------------------------
    def _seguir_comandos(self) -> None:
        """Sigue el log de comandos del shell del alumno."""

        def avisar(tipo: str, payload: dict[str, Any]) -> None:
            self.servidor.enviar(tipo, payload, self.sesion_id, self.mail)

        modulo_comandos.seguir(modulo_comandos.RUTA_LOG_POR_DEFECTO, avisar)

    # -- ciclo --------------------------------------------------------------
    def correr(self) -> None:
        print('[daemon] iniciando monitor', flush=True)
        # El servidor acepta conexiones en un hilo aparte: si aceptara en el
        # hilo principal, la captura nunca empezaria.
        threading.Thread(target=self.servidor.servir, daemon=True).start()
        time.sleep(0.5)
        self.capturador.iniciar()
        print('[daemon] capturando teclado', flush=True)
        threading.Thread(target=self._seguir_comandos, daemon=True).start()
        print('[daemon] siguiendo comandos', flush=True)
        threading.Thread(target=self._seguir_peticiones_de_firma, daemon=True).start()
        print('[daemon] esperando peticiones de firma', flush=True)
        modulo_portapapeles.seguir(self.capturador.display_name, self._al_copiar)
        modulo_archivos.seguir(['/home/alumno'], self._al_crear_archivo)
        print('[daemon] vigilando portapapeles y archivos', flush=True)

        for tecla in self.capturador.iterar():
            self.manejar_tecla(tecla)
            ahora_t = time.time()
            if ahora_t - self.ultimo_envio >= INTERVALO_LOTE:
                self.enviar_lote()
                self.ultimo_envio = ahora_t

    def detener(self) -> None:
        self.enviar_lote()
        self.capturador.detener()
        self.servidor.cerrar()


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
