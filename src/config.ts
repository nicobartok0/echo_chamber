export interface Configuracion {
  /** URL del Echo Server, por ejemplo ws://192.168.0.10:8720 */
  urlServidor: string
  /** Nombre de la imagen del contenedor de trabajo. */
  imagenContenedor: string
  /** Nombre del contenedor de la sesión en curso. */
  nombreContenedor: string
  /** Puerto del host donde escucha el puente con el daemon monitor. */
  puertoPuente: number
  /** Puerto VNC del host. */
  puertoVnc: number
  /** Puerto noVNC del host (el navegador ve el display por acá). */
  puertoNovnc: number
  /** Puerto de code-server en el host. */
  puertoCodeServer: number
}

const PUERTO_POR_DEFECTO = 8720

/**
 * Configuración del chamber.
 *
 * Se lee de variables de entorno para no tener todavía un instalador que
 * escriba un archivo de configuración (ver issue #19).
 */
export function cargarConfiguracion(): Configuracion {
  const urlServidor = process.env['ECHO_SERVIDOR_URL'] ?? `ws://127.0.0.1:${PUERTO_POR_DEFECTO}`

  return {
    urlServidor,
    imagenContenedor: process.env['ECHO_IMAGEN_CONTENEDOR'] ?? 'echo-chamber:latest',
    nombreContenedor: process.env['ECHO_NOMBRE_CONTENEDOR'] ?? 'echo-chamber-sesion',
    puertoPuente: Number(process.env['ECHO_PUERTO_PUENTE'] ?? 9300),
    puertoVnc: Number(process.env['ECHO_PUERTO_VNC'] ?? 5901),
    puertoNovnc: Number(process.env['ECHO_PUERTO_NOVNC'] ?? 6080),
    puertoCodeServer: Number(process.env['ECHO_PUERTO_CODE_SERVER'] ?? 8080),
  }
}
