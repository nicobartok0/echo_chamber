/**
 * Tipos del cliente noVNC.
 *
 * El paquete no los trae: son pocos y estables.
 */
declare module '@novnc/novnc' {
  export interface OpcionesRFB {
    credentials?: Record<string, string>
    shared?: boolean
    repeaterID?: string
    wsProtocols?: string[]
    viewOnly?: boolean
  }

  export default class RFB extends EventTarget {
    constructor(target: HTMLElement, urlOrChannel: string | object, options?: OpcionesRFB)
    scaleViewport: boolean
    resizeSession: boolean
    focusOnClick: boolean
    viewOnly: boolean
    clipViewport: boolean
    disconnect(): void
    connect(): void
    addEventListener(type: string, listener: (event: Event) => void): void
    removeEventListener(type: string, listener: (event: Event) => void): void
  }
}
