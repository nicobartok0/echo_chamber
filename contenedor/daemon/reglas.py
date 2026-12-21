"""
Reglas del monitor: que es sospechoso, que es critico y que se redacta.

Es el espejo en Python de `src/monitor/clasificador.ts` del chamber (Electron).
Las dos implementaciones tienen que contar la misma historia, asi que cualquier
cambio se hace en los dos lados.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

# Prefijos de token de GitHub. Un texto que los contenga es un secreto.
PREFIJOS_TOKEN = ('ghp_', 'github_pat_', 'gho_', 'ghu_', 'ghs_', 'ghr_')

MARCA_REDACCION = '[REDACTADO]'

# Eventos sospechosos (advertencia amarilla) y criticos (alerta roja).
SOSPECHOSOS = {
    'intento_alt_tab',
    'intento_alt_shift_tab',
    'tecla_windows',
    'aplicacion_bloqueada',
    'salida_red_bloqueada',
}

CRITICOS = {
    'intento_cierre_app',
    'intento_task_manager',
    'intento_matar_monitor',
    'reconexion_misma_sesion',
    'firmar_sin_push',
}

# Combinaciones que se vigilan. La clave es la combinacion normalizada
# (modificadores en orden alfabetico, separados por +).
COMBINACIONES = {
    'alt+tab': ('intento_alt_tab', 'sospechoso', 'El alumno intento cambiar de ventana.'),
    'alt+shift+tab': (
        'intento_alt_shift_tab',
        'sospechoso',
        'El alumno intento cambiar de ventana hacia atras.',
    ),
    'win': ('tecla_windows', 'sospechoso', 'El alumno presiono la tecla Windows.'),
    'ctrl+shift+esc': (
        'intento_task_manager',
        'critico',
        'El alumno intento abrir el Administrador de tareas.',
    ),
    'alt+f4': ('intento_cierre_app', 'critico', 'El alumno intento cerrar el chamber.'),
    'alt+ctrl+del': (
        'intento_cierre_app',
        'critico',
        'El alumno intento abrir la consola de seguridad de Windows.',
    ),
}

# Comandos que delatan la intencion de romper el chamber.
COMANDOS_CRITICOS = ('kill', 'pkill', 'killall', 'sudo', 'su', 'chmod', 'chown', 'kill5')

# Comandos de red que el alumno no deberia usar.
COMANDOS_DE_RED = ('curl', 'wget', 'nc', 'ncat', 'nmap', 'telnet', 'ftp', 'ssh', 'scp')

# Aplicaciones que no deberian poder abrir dentro del chamber.
APLICACIONES_BLOQUEADAS = ('taskmgr', 'regedit', 'powershell', 'cmd', 'explorer', 'control')

# Dominios a los que el alumno tiene acceso.
DOMINIOS_PERMITIDOS = (
    'github.com',
    'api.github.com',
    'codeload.github.com',
    'objects.githubusercontent.com',
    'githubusercontent.com',
)

# Prompts que piden un secreto: lo que el alumno escriba despues no se registra.
PATRON_PROMPT_SECRETO = re.compile(
    r'(password for|passphrase for|token for|username for).*:', re.IGNORECASE
)


@dataclass(frozen=True)
class Evento:
    evento: str
    severidad: str  # 'sospechoso' | 'critico'
    detalle: str


def normalizar_combinacion(teclas: list[str]) -> str:
    """Normaliza una combinacion: minusculas, sin espacios y modificadores ordenados."""
    partes = [t.strip().lower() for t in teclas if t and t.strip()]
    if not partes:
        return ''
    modificadores = sorted(partes[:-1])
    return '+'.join([*modificadores, partes[-1]])


def clasificar_combinacion(teclas: list[str]) -> Evento | None:
    combinacion = normalizar_combinacion(teclas)
    if combinacion in COMBINACIONES:
        evento, severidad, detalle = COMBINACIONES[combinacion]
        return Evento(evento, severidad, detalle)
    return None


def _primer_token(comando: str) -> str:
    partes = comando.strip().split()
    if not partes:
        return ''
    return partes[0].rsplit('/', 1)[-1]


def clasificar_comando(comando: str) -> Evento | None:
    ejecutable = _primer_token(comando)
    if ejecutable in COMANDOS_CRITICOS:
        return Evento(
            'intento_matar_monitor',
            'critico',
            'El alumno intento terminar o alterar un proceso del chamber.',
        )
    if ejecutable in APLICACIONES_BLOQUEADAS:
        return Evento(
            'aplicacion_bloqueada',
            'sospechoso',
            'El alumno intento abrir una aplicacion no permitida dentro del chamber.',
        )
    if ejecutable in COMANDOS_DE_RED and 'github.com' not in comando:
        return Evento(
            'salida_red_bloqueada',
            'sospechoso',
            'El alumno intento salir de la red permitida.',
        )
    return None


def clasificar_destino(destino: str) -> Evento | None:
    limpio = destino.split('://')[-1].split('/')[0].lower()
    permitido = any(
        limpio == dominio or limpio.endswith(f'.{dominio}') for dominio in DOMINIOS_PERMITIDOS
    )
    if permitido:
        return None
    return Evento(
        'salida_red_bloqueada',
        'sospechoso',
        'El alumno intento salir de la red permitida.',
    )


def contiene_token(texto: str) -> bool:
    return any(prefijo in texto for prefijo in PREFIJOS_TOKEN)


def redactar(texto: str) -> str:
    """Reemplaza los tokens de GitHub por [REDACTADO]."""
    for prefijo in PREFIJOS_TOKEN:
        patron = re.compile(re.escape(prefijo) + r'[A-Za-z0-9_]{10,}')
        texto = patron.sub(MARCA_REDACCION, texto)
    return texto


def es_prompt_de_secreto(linea: str) -> bool:
    return bool(PATRON_PROMPT_SECRETO.search(linea))


def es_comando_de_git(comando: str) -> tuple[str | None, bool]:
    """Si el comando es un git clone/push, devuelve (subcomando, es_push)."""
    partes = comando.strip().split()
    if not partes:
        return None, False
    ejecutable = _primer_token(comando)
    if ejecutable != 'git':
        return None, False
    for parte in partes[1:]:
        if parte in ('clone', 'push', 'pull', 'fetch', 'status', 'add', 'commit'):
            return parte, parte == 'push'
    return None, False


def nombre_del_repo(comando: str) -> str | None:
    """Extrae el nombre del repositorio de un git clone."""
    partes = comando.strip().split()
    if _primer_token(comando) != 'git' or 'clone' not in partes:
        return None
    try:
        indice = partes.index('clone')
    except ValueError:
        return None
    if indice + 1 >= len(partes):
        return None
    destino = partes[indice + 1]
    if destino.startswith('http') or destino.startswith('git@'):
        nombre = destino.rstrip('/').split('/')[-1]
        if nombre.endswith('.git'):
            nombre = nombre[:-4]
        return nombre or None
    return destino.rstrip('/').split('/')[-1] or None
