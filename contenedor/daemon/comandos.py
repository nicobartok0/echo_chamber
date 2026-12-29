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
        # El ultimo repositorio clonado: es sobre el que se hace el push.
        self.ultimo_repo_clonado: str | None = None

    # -- lectura del log ----------------------------------------------------
    def leer_nuevos(self) -> list[str]:
        """Devuelve las lineas nuevas del log.

        Se lee en modo BINARIO: en modo texto, tell() devuelve una posicion
        opaca y no se puede restar el tamano de la linea pendiente. Si se
        hiciera, el siguiente seek() fallaria y el hilo del monitoreo
        moriria en silencio.
        """
        if not os.path.exists(self.ruta):
            return []
        with open(self.ruta, 'rb') as archivo:
            archivo.seek(self.posicion)
            datos = archivo.read()
            self.posicion = archivo.tell()
        if not datos:
            return []
        lineas = datos.decode('utf-8', 'replace').split('\n')
        # La ultima puede estar incompleta: se deja para la proxima lectura.
        if lineas[-1]:
            self.posicion -= len(lineas[-1].encode('utf-8'))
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
                self.ultimo_repo_clonado = nombre
                return ('hito', {'hito': 'repositorio_clonado', 'nombre': nombre})
        elif subcomando == 'push':
            # El push es sobre el ultimo repositorio clonado: el comando no
            # dice el nombre (por ejemplo, "git push origin HEAD:main").
            nombre = reglas.nombre_del_repo(comando) or self.ultimo_repo_clonado or ''
            return ('hito', {'hito': 'repositorio_pusheado', 'nombre': nombre})
        return None


def seguir(ruta: str, al_mensaje: Callable[[str, dict[str, Any]], None]) -> None:
    """Sigue el log de comandos y avisa cada mensaje.

    Si algo falla, se avisa y se sigue: el monitoreo de la terminal no se
    puede quedar caido en silencio.
    """
    watcher = WatcherComandos(ruta)
    while True:
        try:
            for tipo, payload in watcher.procesar(watcher.leer_nuevos()):
                al_mensaje(tipo, payload)
        except Exception as e:  # noqa: BLE001
            print(f'[daemon] error leyendo el log de comandos: {e}', flush=True)
        time.sleep(0.2)
