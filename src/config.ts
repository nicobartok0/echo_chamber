export interface Configuracion {
  /** URL del Echo Server, por ejemplo ws://192.168.0.10:8720 */
  urlServidor: string
  /** Nombre de la imagen del contenedor de trabajo. */
  imagenContenedor: string
  /** Nombre del contenedor de la sesion en curso. */
  nombreContenedor: string
}

const PUERTO_POR_DEFECTO = 8720

/**
 * Configuracion del chamber.
 *
 * Se lee de variables de entorno para no tener todavia un instalador que
 * escriba un archivo de configuracion (ver issue #19).
 */
export function cargarConfiguracion(): Configuracion {
  const urlServidor = process.env['ECHO_SERVIDOR_URL'] ?? `ws://127.0.0.1:${PUERTO_POR_DEFECTO}`

  return {
    urlServidor,
    imagenContenedor: process.env['ECHO_IMAGEN_CONTENEDOR'] ?? 'echo-chamber',
    nombreContenedor: process.env['ECHO_NOMBRE_CONTENEDOR'] ?? 'echo-chamber-sesion',
  }
}
