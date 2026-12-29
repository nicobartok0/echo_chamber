import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Configuración del chamber.
 *
 * Se lee, en este orden:
 *   1. el archivo de configuración (`config.json` en la carpeta de datos de
 *      la app): es lo que se edita a mano en el laboratorio;
 *   2. las variables de entorno;
 *   3. los valores por defecto.
 *
 * Todas las variables usan el mismo criterio (en español), porque mezclarlas
 * fue justo lo que hizo perder tiempo en la primera prueba.
 */

export interface Configuracion {
  /** URL del Echo Server, por ejemplo ws://192.168.0.10:8720 */
  urlServidor: string
  /** Nombre de la imagen del contenedor de trabajo. */
  imagenContenedor: string
  /** Nombre del contenedor de la sesión en curso. */
  nombreContenedor: string
  /** Puerto del host donde se publica el puente con el daemon monitor. */
  puertoPuente: number
  /** Puerto VNC del host. */
  puertoVnc: number
  /** Puerto noVNC del host (el navegador ve el display por acá). */
  puertoNovnc: number
  /** Puerto de code-server en el host. */
  puertoCodeServer: number
}

export interface ArchivoDeConfiguracion {
  servidor?: string
  imagenContenedor?: string
  nombreContenedor?: string
  puertoPuente?: number
  puertoVnc?: number
  puertoNovnc?: number
  puertoCodeServer?: number
}

const PUERTO_POR_DEFECTO = 8720

export function rutaDeLaConfiguracion(directorioUsuario: string): string {
  return join(directorioUsuario, 'config.json')
}

/** Lee el archivo de configuración, si está. */
export function leerArchivoDeConfiguracion(directorioUsuario: string): ArchivoDeConfiguracion {
  const ruta = rutaDeLaConfiguracion(directorioUsuario)
  if (!existsSync(ruta)) return {}
  try {
    return JSON.parse(readFileSync(ruta, 'utf-8')) as ArchivoDeConfiguracion
  } catch (error) {
    console.error(`[chamber] no se pudo leer ${ruta}:`, error)
    return {}
  }
}

export function cargarConfiguracion(directorioUsuario: string): Configuracion {
  const archivo = leerArchivoDeConfiguracion(directorioUsuario)

  const numero = (
    delArchivo: number | undefined,
    delEntorno: string | undefined,
    porDefecto: number,
  ): number => {
    if (delArchivo !== undefined && Number.isFinite(delArchivo)) return delArchivo
    const desdeEntorno = Number(delEntorno)
    if (delEntorno !== undefined && Number.isFinite(desdeEntorno)) return desdeEntorno
    return porDefecto
  }

  const urlServidor =
    archivo.servidor ?? process.env['ECHO_SERVIDOR_URL'] ?? `ws://127.0.0.1:${PUERTO_POR_DEFECTO}`

  return {
    urlServidor,
    imagenContenedor:
      archivo.imagenContenedor ?? process.env['ECHO_IMAGEN_CONTENEDOR'] ?? 'echo-chamber:latest',
    nombreContenedor:
      archivo.nombreContenedor ?? process.env['ECHO_NOMBRE_CONTENEDOR'] ?? 'echo-chamber-sesion',
    puertoPuente: numero(archivo.puertoPuente, process.env['ECHO_PUERTO_PUENTE'], 9300),
    puertoVnc: numero(archivo.puertoVnc, process.env['ECHO_PUERTO_VNC'], 5901),
    puertoNovnc: numero(archivo.puertoNovnc, process.env['ECHO_PUERTO_NOVNC'], 6080),
    puertoCodeServer: numero(
      archivo.puertoCodeServer,
      process.env['ECHO_PUERTO_CODE_SERVER'],
      8080,
    ),
  }
}
