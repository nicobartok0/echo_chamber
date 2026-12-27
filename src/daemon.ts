import { connect, type Socket } from 'node:net'
import { randomBytes } from 'node:crypto'
import { validarMensaje } from './contrato/validar'
import type { Mensaje } from './contrato/tipos'

/**
 * Puente entre el daemon monitor (dentro del contenedor) y la app.
 *
 * El daemon corre en Linux y la app en Windows, así que no hay socket Unix
 * en común. El daemon **escucha** adentro del contenedor y la app **se
 * conecta** al puerto publicado:
 *
 *     host 127.0.0.1:9300  ->  contenedor :9300  ->  daemon
 *
 * Es al revés de lo que se suele hacer a primera vista, pero es lo único que
 * funciona: si la app escuchara en el host, Docker no podría publicar ese
 * mismo puerto para el contenedor.
 *
 * El puerto se publica sólo en 127.0.0.1 y además el daemon pide un token
 * en el primer mensaje, para que ningún otro contenedor de la red del
 * laboratorio se pueda conectar.
 *
 * Ver docs/architecture/010_daemon_monitor.md.
 */

export interface OpcionesPuente {
  /** Puerto del host donde está publicado el daemon. */
  puerto: number
  /** Token que el daemon exige en el primer mensaje. */
  token: string
  /** Se llama con cada mensaje válido que manda el daemon. */
  alMensaje: (mensaje: Mensaje) => void
  /** Se llama cuando el daemon se conecta o se desconecta. */
  alEstado?: (conectado: boolean) => void
}

export function tokenAleatorio(): string {
  return randomBytes(24).toString('hex')
}

export class PuenteDelDaemon {
  private socket: Socket | null = null
  private buffer = ''
  private sesionId: string | null = null
  private cerrado = false
  private reintento: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly opciones: OpcionesPuente) {}

  /** El id de sesión con el que se etiquetan los mensajes del daemon. */
  set sesion(id: string | null) {
    this.sesionId = id
  }

  /**
   * Conecta con el daemon. Reintenta solo: el daemon puede arrancar después
   * de que la app intente conectarse.
   */
  conectar(): void {
    if (this.cerrado) return
    const socket = connect({ port: this.opciones.puerto, host: '127.0.0.1' }, () => {
      socket.setEncoding('utf-8')
      socket.write(JSON.stringify({ token: this.opciones.token }) + '\n')
      this.opciones.alEstado?.(true)
    })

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

    this.socket = socket
  }

  private procesar(linea: string): void {
    if (!linea.trim()) return
    let crudo: unknown
    try {
      crudo = JSON.parse(linea)
    } catch {
      return
    }
    // El primer mensaje es el saludo con el token.
    if (crudo && typeof crudo === 'object' && 'token' in crudo) {
      return
    }
    const validado = validarMensaje(crudo)
    if (!validado.ok) {
      console.error('[puente] mensaje invalido del daemon:', validado.errores.join('; '))
      return
    }
    const mensaje = validado.mensaje
    // El daemon no siempre conoce el id de sesion: lo completamos aca.
    if (!mensaje.sesion_id && this.sesionId) {
      mensaje.sesion_id = this.sesionId
    }
    this.opciones.alMensaje(mensaje)
  }

  /** Manda un mensaje al daemon (por ejemplo, la respuesta a una firma). */
  enviar(mensaje: Mensaje): void {
    if (!this.socket || !this.socket.writable) {
      return
    }
    this.socket.write(JSON.stringify(mensaje) + '\n')
  }

  private programarReintento(): void {
    if (this.cerrado || this.reintento) return
    this.reintento = setTimeout(() => {
      this.reintento = null
      this.conectar()
    }, 2000)
  }

  cerrar(): void {
    this.cerrado = true
    if (this.reintento) {
      clearTimeout(this.reintento)
      this.reintento = null
    }
    this.socket?.destroy()
    this.socket = null
  }
}
