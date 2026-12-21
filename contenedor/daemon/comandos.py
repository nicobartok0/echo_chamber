"""
Observa los comandos que el alumno ejecuta en la terminal.

El shell del alumno tiene un trap DEBUG que anota cada comando en
`/run/echo/comandos.log`. El daemon lo sigue y de ahi arma:

  - el mensaje `comando` del contrato (comando y desenlace),
  - los hitos `repositorio_clonado` y `repositorio_pusheado`,
  - los eventos sospechosos (kill, sudo, curl a un destino no permitido).

Tambien decide cuando hay que dejar de registrar teclas: despues de un
comando que puede pedir una credencial (git clone, git push, git credential),
el alumno escribe la contrasena y esas teclas no se registran.
"""
from __future__ import annotations

import os
import time
from typing import Any, Callable

import reglas

RUTA_LOG_POR_DEFECTO = '/run/echo/comandos.log'

# Comandos despues de los cuales el alumno puede estar escribiendo un secreto.
PIDE_CREDENCIAL = (
    'git clone',
    'git push',
    'git pull',
    'git fetch',
    'git credential',
    'git login',
    'gh auth login',
)


# El propio hook del shell pasa por el trap DEBUG: hay que descartar sus
# comandos para no ensuciar el log.
RUIDO_HOOK = (
    '__echo_registrar',
    'PROMPT_COMMAND=',
    '[[ -n "${PROMPT_COMMAND:-}" ]]',
)


class WatcherComandos:
    def __init__(self, ruta: str | None = None):
        self.ruta = ruta or os.environ.get('ECHO_COMANDOS_LOG', RUTA_LOG_POR_DEFECTO)
        self.posicion = 0
        self.ultimo_comando: str | None = None
        self.suprimir_hasta_enter = False

    # -- lectura del log ----------------------------------------------------
    def leer_nuevos(self) -> list[str]:
        """Devuelve las lineas nuevas del log."""
        if not os.path.exists(self.ruta):
            return []
        with open(self.ruta, 'r', encoding='utf-8', errors='replace') as archivo:
            archivo.seek(self.posicion)
            contenido = archivo.read()
            self.posicion = archivo.tell()
        if not contenido:
            return []
        lineas = contenido.split('\n')
        # La ultima puede estar incompleta: se deja para la proxima lectura.
        self.posicion -= len(lineas[-1].encode('utf-8')) if lineas[-1] else 0
        return [linea for linea in lineas[:-1] if linea]

    # -- procesamiento ------------------------------------------------------
    def procesar(self, lineas: list[str]) -> list[tuple[str, dict[str, Any]]]:
        """Devuelve los mensajes a emitir."""
        mensajes: list[tuple[str, dict[str, Any]]] = []
        for linea in lineas:
            if not linea:
                continue
            tipo, _, contenido = linea.partition('\t')
            if tipo == 'C':
                if any(contenido.strip().startswith(r) for r in RUIDO_HOOK):
                    continue
                self.ultimo_comando = contenido
                if any(contenido.strip().startswith(p) for p in PIDE_CREDENCIAL):
                    self.suprimir_hasta_enter = True
                continue
            if tipo == 'E':
                comando = self.ultimo_comando
                self.ultimo_comando = None
                if comando is None:
                    continue
                try:
                    codigo = int(contenido.strip() or '0')
                except ValueError:
                    codigo = 0
                ok = codigo == 0
                mensajes.append(
                    (
                        'comando',
                        {
                            'comando': reglas.redactar(comando),
                            'resultado': 'ok' if ok else 'error',
                            'codigo': codigo,
                        },
                    )
                )
                evento = reglas.clasificar_comando(comando)
                if evento:
                    mensajes.append(
                        (
                            'evento',
                            {
                                'evento': evento.evento,
                                'severidad': evento.severidad,
                                'detalle': evento.detalle,
                            },
                        )
                    )
                hito = self._hito(comando, ok)
                if hito:
                    mensajes.append(hito)
        return mensajes

    def _hito(self, comando: str, ok: bool) -> tuple[str, dict[str, Any]] | None:
        if not ok:
            return None
        subcomando, es_push = reglas.es_comando_de_git(comando)
        if subcomando == 'clone':
            nombre = reglas.nombre_del_repo(comando)
            if nombre:
                return ('hito', {'hito': 'repositorio_clonado', 'nombre': nombre})
        elif subcomando == 'push':
            nombre = reglas.nombre_del_repo(comando) or ''
            return ('hito', {'hito': 'repositorio_pusheado', 'nombre': nombre})
        return None


def seguir(ruta: str, al_mensaje: Callable[[str, dict[str, Any]], None]) -> None:
    """Sigue el log de comandos y avisa cada mensaje."""
    watcher = WatcherComandos(ruta)
    while True:
        for tipo, payload in watcher.procesar(watcher.leer_nuevos()):
            al_mensaje(tipo, payload)
        time.sleep(0.2)
