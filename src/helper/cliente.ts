import { connect, type Socket } from 'node:net'
import { randomBytes } from 'node:crypto'
import type { CodigoEvento } from '../contrato/tipos'

/**
 * Cliente del helper de Windows.
 *
 * El helper corre como servicio de Windows (LocalSystem) y avisa por un named
 * pipe de los intentos de salirse del chamber. La app los recibe y los
 * reporta como actividad sospechosa.
 *
 * Ver helper-windows/README.md.
 */

export const RUTA_DEL_PIPE = '\\\\.\\pipe\\echo-chamber'

export type Severidad = 'sospechoso' | 'critico'

export interface AvisoDelHelper {
  tipo: 'evento'
  evento: CodigoEvento
  severidad: Severidad
  detalle: string
  timestamp: string
}

/** Los eventos que el helper puede reportar (el catalogo del contrato). */
export const EVENTOS_DEL_HELPER: CodigoEvento[] = [
  'intento_alt_tab',
  'intento_alt_shift_tab',
  'tecla_windows',
  'intento_cierre_app',
  'intento_task_manager',
]

function esEventoValido(evento: string): evento is CodigoEvento {
  return (EVENTOS_DEL_HELPER as string[]).includes(evento)
}

export interface OpcionesHelper {
  /** Ruta del named pipe. */
  ruta?: string
  /** Se llama con cada aviso del helper. */
  alAviso: (aviso: AvisoDelHelper) => void
  /** Se llama cuando el helper se conecta o se desconecta. */
  alEstado?: (conectado: boolean) => void
  /** Cada quantos segundos se reintenta la conexion. */
  intervaloReintento?: number
}

export class ClienteDelHelper {
  private socket: Socket | null = null
  private buffer = ''
  private temporizador: ReturnType<typeof setTimeout> | null = null
  private cerrado = false

  constructor(private readonly opciones: OpcionesHelper) {}

  /** Conecta con el helper. Si no esta, reintenta solo. */
  conectar(): void {
    if (this.cerrado) return
    const socket = connect({ path: this.opciones.ruta ?? RUTA_DEL_PIPE })

    socket.on('connect', () => {
      this.socket = socket
      this.opciones.alEstado?.(true)
    })

    socket.setEncoding('utf-8')
    socket.on('data', (datos: string) => {
      this.buffer += datos
      let corte = this.buffer.indexOf('\n')
      while (corte !== -1) {
        const linea = this.buffer.slice(0, corte)
        this.buffer = this.buffer.slice(corte + 1)
        this.procesar(linea)
        corte = this.buffer.indexOf('\n')
      }
    })

    socket.on('close', () => {
      this.socket = null
      this.opciones.alEstado?.(false)
      this.programarReintento()
    })

    socket.on('error', () => {
      // El evento 'close' se encarga de reintentar.
    })
  }

  private procesar(linea: string): void {
    if (!linea.trim()) return
    let crudo: unknown
    try {
      crudo = JSON.parse(linea)
    } catch {
      return
    }
    if (!crudo || typeof crudo !== 'object') return
    const aviso = crudo as Partial<AvisoDelHelper>
    if (aviso.tipo !== 'evento' || !aviso.evento) return
    // El helper es otro programa: solo pasan los eventos del catalogo.
    if (!esEventoValido(aviso.evento)) return
    this.opciones.alAviso({
      tipo: 'evento',
      evento: aviso.evento,
      severidad: aviso.severidad ?? 'critico',
      detalle: aviso.detalle ?? '',
      timestamp: aviso.timestamp ?? new Date().toISOString(),
    })
  }

  private programarReintento(): void {
    if (this.cerrado || this.temporizador) return
    this.temporizador = setTimeout(() => {
      this.temporizador = null
      this.conectar()
    }, this.opciones.intervaloReintento ?? 3000)
  }

  cerrar(): void {
    this.cerrado = true
    if (this.temporizador) {
      clearTimeout(this.temporizador)
      this.temporizador = null
    }
    this.socket?.destroy()
    this.socket = null
  }
}

/** Un identificador aleatorio para distinguir las sesiones del helper. */
export function idDeSesion(): string {
  return randomBytes(8).toString('hex')
}
