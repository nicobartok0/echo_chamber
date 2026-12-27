import WebSocket from 'ws'
import { validarMensaje } from '../contrato/validar'
import type { Mensaje } from '../contrato/tipos'

export interface Credenciales {
  key: string
  mail: string
  contrasena: string
  /** Sesion que se quiere reanudar (ventana de gracia). */
  sesion_id?: string | null
}

export type EstadoConexion = 'iniciando' | 'conectado' | 'desconectado'

export interface ClienteOpciones {
  url: string
  credenciales: Credenciales
  alMensaje: (mensaje: Mensaje) => void
  alEstado?: (estado: EstadoConexion) => void
  /** Espera inicial entre reintentos, en milisegundos. */
  esperaInicial?: number
}

const ESPERA_MAXIMA = 15_000

/**
 * Cliente de sesion del chamber.
 *
 * - Autentica en el primer mensaje (ver /shared/eventos.md).
 * - Reenvia los mensajes que no pudo mandar, en orden, cuando vuelve la conexion.
 * - Es el unico camino de salida del chamber: el daemon del contenedor no habla
 *   con el server directamente.
 */
export class ClienteDeSesion {
  private socket: WebSocket | null = null
  private readonly pendientes: Mensaje[] = []
  private espera: number
  private cerrado = false
  private reconectar: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly opciones: ClienteOpciones) {
    this.espera = opciones.esperaInicial ?? 500
  }

  conectar(): void {
    this.cerrado = false
    this.abrir()
  }

  /**
   * Encola un mensaje. Si el socket no esta abierto, queda en el buffer
   * para salir apenas vuelva la conexion.
   */
  enviar(mensaje: Mensaje): void {
    if (!this.puedeEnviar()) {
      this.pendientes.push(mensaje)
      return
    }
    this.socket?.send(JSON.stringify(mensaje))
  }

  cerrar(): void {
    this.cerrado = true
    if (this.reconectar) {
      clearTimeout(this.reconectar)
      this.reconectar = null
    }
    this.socket?.close()
    this.socket = null
  }

  get mensajesPendientes(): number {
    return this.pendientes.length
  }

  private abrir(): void {
    this.opciones.alEstado?.('iniciando')
    const socket = new WebSocket(this.opciones.url)
    this.socket = socket

    socket.on('open', () => {
      this.espera = this.opciones.esperaInicial ?? 500
      this.opciones.alEstado?.('conectado')
      this.enviarAutenticacion()
      this.vaciarPendientes()
    })

    socket.on('message', (datos) => {
      let crudo: unknown
      try {
        crudo = JSON.parse(datos.toString())
      } catch {
        return
      }
      const validado = validarMensaje(crudo)
      if (!validado.ok) {
        return
      }
      this.opciones.alMensaje(validado.mensaje)
    })

    socket.on('close', () => {
      this.opciones.alEstado?.('desconectado')
      this.socket = null
      if (!this.cerrado) {
        this.programarReintento()
      }
    })

    socket.on('error', () => {
      // El evento 'close' se encarga de reintentar.
    })
  }

  private enviarAutenticacion(): void {
    const { key, mail, contrasena, sesion_id } = this.opciones.credenciales
    this.socket?.send(
      JSON.stringify({
        tipo: 'autenticar',
        sesion_id: null,
        mail,
        timestamp: new Date().toISOString(),
        payload: { key, mail, contrasena, ...(sesion_id ? { sesion_id } : {}) },
      }),
    )
  }

  private vaciarPendientes(): void {
    while (this.pendientes.length > 0) {
      const mensaje = this.pendientes.shift()
      if (!mensaje) break
      this.socket?.send(JSON.stringify(mensaje))
    }
  }

  private puedeEnviar(): boolean {
    return this.socket !== null && this.socket.readyState === WebSocket.OPEN
  }

  private programarReintento(): void {
    if (this.reconectar) return
    const espera = this.espera
    this.espera = Math.min(espera * 2, ESPERA_MAXIMA)
    this.reconectar = setTimeout(() => {
      this.reconectar = null
      if (!this.cerrado) this.abrir()
    }, espera)
  }
}
