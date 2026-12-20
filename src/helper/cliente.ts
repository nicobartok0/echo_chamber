import type { Accion, EventoDetectado } from '../monitor/clasificador'

export type EstadoHelper = 'disponible' | 'no-disponible' | 'error'

/**
 * API del helper de Windows (servicio SYSTEM).
 *
 * El helper es el unico proceso con permisos para mirar todo lo que hace el
 * alumno: hooks de teclado de bajo nivel, portapapeles y bloqueo de las
 * combinaciones del sistema operativo.
 *
 * Todavia no esta implementado (ver issue #15): por ahora la interfaz existe
 * para poder testear el chamber sin el servicio corriendo.
 */
export interface HelperApi {
  estado(): Promise<EstadoHelper>
  /** Las acciones observadas por el helper llegan por aca. */
  acciones(callback: (accion: Accion) => void): void
  /** Cierra la sesion del chamber de forma controlada. */
  cerrarSesion(motivo: string): Promise<void>
}

export const RUTO_PIPE_POR_DEFECTO = '\\\\.\\pipe\\echo-chamber'

/**
 * Cliente del helper. En desarrollo (sin el servicio instalado) queda
 * deshabilitado y no rompe la app.
 */
export class ClienteDelHelper implements HelperApi {
  private observadores: ((accion: Accion) => void)[] = []

  constructor(private readonly rutaPipe: string = RUTO_PIPE_POR_DEFECTO) {}

  async estado(): Promise<EstadoHelper> {
    return 'no-disponible'
  }

  acciones(callback: (accion: Accion) => void): void {
    this.observadores.push(callback)
  }

  async cerrarSesion(_motivo: string): Promise<void> {
    // Sin helper no hay nada que hacer: el chamber se cierra desde el proceso main.
  }

  /** Clasifica una accion y la entrega a los observadores, si es sospechosa. */
  notificar(accion: Accion, clasificar: (accion: Accion) => EventoDetectado | null): void {
    const evento = clasificar(accion)
    if (!evento) return
    for (const observador of this.observadores) {
      observador(accion)
    }
  }

  get ruta(): string {
    return this.rutaPipe
  }
}
