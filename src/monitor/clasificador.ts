import type { Severidad } from '../contrato/tipos'

export type CodigoEvento =
  | 'intento_alt_tab'
  | 'intento_alt_shift_tab'
  | 'tecla_windows'
  | 'aplicacion_bloqueada'
  | 'salida_red_bloqueada'
  | 'intento_cierre_app'
  | 'intento_task_manager'
  | 'intento_matar_monitor'
  | 'reconexion_misma_sesion'
  | 'firmar_sin_push'

/** Lo que el chamber observa y que hay que clasificar. */
export type Accion =
  | { tipo: 'combinacion'; teclas: string }
  | { tipo: 'comando'; comando: string }
  | { tipo: 'red'; destino: string }

export interface EventoDetectado {
  evento: CodigoEvento
  severidad: Severidad
  detalle: string
}

interface Regla {
  evento: CodigoEvento
  severidad: Severidad
  detalle: string
  aplica: (accion: Accion) => boolean
}

/**
 * Dominios a los que el alumno tiene acceso (ver /shared/eventos.md).
 * Cualquier otro destino es una salida de la red permitida.
 */
export const DOMINIOS_PERMITIDOS = [
  'github.com',
  'api.github.com',
  'codeload.github.com',
  'objects.githubusercontent.com',
  'githubusercontent.com',
]

interface CombinacionSospechosa {
  evento: CodigoEvento
  severidad: Severidad
  detalle: string
}

/**
 * Combinaciones a vigilar. Las claves estan normalizadas con
 * normalizarTeclas (modificadores ordenados, sin espacios).
 */
const COMBINACIONES: Record<string, CombinacionSospechosa> = {
  'alt+tab': {
    evento: 'intento_alt_tab',
    severidad: 'sospechoso',
    detalle: 'El alumno intento cambiar de ventana.',
  },
  'alt+shift+tab': {
    evento: 'intento_alt_shift_tab',
    severidad: 'sospechoso',
    detalle: 'El alumno intento cambiar de ventana hacia atras.',
  },
  win: {
    evento: 'tecla_windows',
    severidad: 'sospechoso',
    detalle: 'El alumno presiono la tecla Windows.',
  },
  'ctrl+shift+esc': {
    evento: 'intento_task_manager',
    severidad: 'critico',
    detalle: 'El alumno intento abrir el Administrador de tareas.',
  },
  'alt+f4': {
    evento: 'intento_cierre_app',
    severidad: 'critico',
    detalle: 'El alumno intento cerrar el chamber.',
  },
  'alt+ctrl+del': {
    evento: 'intento_cierre_app',
    severidad: 'critico',
    detalle: 'El alumno intento abrir la consola de seguridad de Windows.',
  },
}

/**
 * Normaliza la notacion de una combinacion: minusculas, sin espacios y con
 * los modificadores ordenados, para que el orden de pulsacion no importe.
 */
export function normalizarTeclas(teclas: string): string {
  const partes = teclas
    .toLowerCase()
    .trim()
    .split(/[\s+-]+/)
    .filter((parte) => parte.length > 0)
  if (partes.length === 0) return ''
  const modificadores = partes.slice(0, -1).sort()
  return [...modificadores, partes[partes.length - 1]].join('+')
}

const COMANDOS_SOSPECHOSOS = ['curl', 'wget', 'nc', 'ncat', 'nmap', 'telnet', 'ftp', 'ssh', 'scp']
const COMANDOS_CRITICOS = ['kill', 'pkill', 'killall', 'sudo', 'su', 'chmod', 'chown', 'kill5']

const REGLAS: Regla[] = [
  {
    evento: 'intento_matar_monitor',
    severidad: 'critico',
    detalle: 'El alumno intento terminar o alterar un proceso del chamber.',
    aplica: (accion) =>
      accion.tipo === 'comando' &&
      COMANDOS_CRITICOS.some((comando) => comandoEn(accion.comando, comando)),
  },
  {
    evento: 'salida_red_bloqueada',
    severidad: 'sospechoso',
    detalle: 'El alumno intento salir de la red permitida.',
    aplica: (accion) => {
      if (accion.tipo === 'red') {
        return !dominioPermitido(accion.destino)
      }
      if (accion.tipo === 'comando') {
        return (
          COMANDOS_SOSPECHOSOS.some((comando) => comandoEn(accion.comando, comando)) &&
          !accion.comando.includes('github.com')
        )
      }
      return false
    },
  },
  {
    evento: 'aplicacion_bloqueada',
    severidad: 'sospechoso',
    detalle: 'El alumno intento abrir una aplicacion no permitida dentro del chamber.',
    aplica: (accion) =>
      accion.tipo === 'comando' &&
      ['taskmgr', 'regedit', 'powershell', 'cmd', 'explorer', 'control'].some((aplicacion) =>
        comandoEn(accion.comando, aplicacion),
      ),
  },
]

/**
 * Clasifica una accion observada. Devuelve null cuando la accion no es sospechosa.
 *
 * Nota: Ctrl+C y Ctrl+V NO son sospechosos: el contenido copiado ya queda
 * registrado en los snapshots del portapapeles.
 */
export function clasificar(accion: Accion): EventoDetectado | null {
  if (accion.tipo === 'combinacion') {
    const combinacion = COMBINACIONES[normalizarTeclas(accion.teclas)]
    if (!combinacion) return null
    return {
      evento: combinacion.evento,
      severidad: combinacion.severidad,
      detalle: combinacion.detalle,
    }
  }

  for (const regla of REGLAS) {
    if (regla.aplica(accion)) {
      return { evento: regla.evento, severidad: regla.severidad, detalle: regla.detalle }
    }
  }
  return null
}

function comandoEn(comando: string, nombre: string): boolean {
  const partes = comando.trim().split(/\s+/)
  return partes.some((parte) => parte === nombre || parte.endsWith(`/${nombre}`))
}

function dominioPermitido(destino: string): boolean {
  const limpio =
    destino
      .replace(/^https?:\/\//, '')
      .split('/')[0]
      ?.toLowerCase() ?? ''
  return DOMINIOS_PERMITIDOS.some(
    (permitido) => limpio === permitido || limpio.endsWith(`.${permitido}`),
  )
}
