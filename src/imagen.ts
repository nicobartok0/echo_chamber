import { execFile } from 'node:child_process'
import { DIGEST_ESPERADO } from './imagen-esperada'

/**
 * Verificación de la integridad de la imagen del contenedor.
 *
 * Ver docs/specs/009_integridad_de_la_imagen.md.
 */

export interface VerificacionDeImagen {
  /** Digest de la imagen local (sha256), o null si no está. */
  digestLocal: string | null
  /** Digest que se construyó desde el repositorio. */
  digestEsperado: string
  /** La imagen está y coincide con la esperada. */
  coincide: boolean
  /** La imagen existe pero el digest no es el esperado. */
  alterada: boolean
  /** Motivo por el que no se puede verificar (si aplica). */
  motivo?: string
}

export const VARIABLE_PERMITIR_NO_VERIFICADA = 'ECHO_PERMITIR_IMAGEN_NO_VERIFICADA'

/** Corre un comando de docker y devuelve la salida (o null si falla). */
export function docker(args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('docker', args, { windowsHide: true }, (error, salida) => {
      resolve(error ? null : salida.trim())
    })
  })
}

/** El digest (id de la imagen) de la imagen local. */
export async function digestDeLaImagen(imagen: string): Promise<string | null> {
  const salida = await docker(['image', 'inspect', '--format', '{{.Id}}', imagen])
  return salida && salida.startsWith('sha256:') ? salida : null
}

/** La imagen existe en la máquina. */
export async function laImagenEsta(imagen: string): Promise<boolean> {
  const salida = await docker(['image', 'inspect', '--format', '{{.Id}}', imagen])
  return salida !== null
}

/**
 * Verifica la imagen local contra la esperada.
 *
 * Si el digest esperado está vacío (no se publicó nada todavía), la
 * verificación se omite y queda dicho.
 */
export async function verificarImagen(imagen: string): Promise<VerificacionDeImagen> {
  const digestLocal = await digestDeLaImagen(imagen)

  if (!digestLocal) {
    return {
      digestLocal: null,
      digestEsperado: DIGEST_ESPERADO,
      coincide: false,
      alterada: false,
      motivo: `La imagen ${imagen} no está en esta máquina. Hay que cargarla (docker load) o bajarla del registry.`,
    }
  }

  if (!DIGEST_ESPERADO) {
    return {
      digestLocal,
      digestEsperado: DIGEST_ESPERADO,
      coincide: false,
      alterada: false,
      motivo:
        'No hay digest esperado registrado: la imagen no se publicó todavía, ' +
        'así que no se puede verificar su integridad.',
    }
  }

  const coincide = digestLocal === DIGEST_ESPERADO
  return {
    digestLocal,
    digestEsperado: DIGEST_ESPERADO,
    coincide,
    alterada: !coincide,
    ...(coincide
      ? {}
      : {
          motivo:
            `La imagen no es la que se construyó desde el repositorio.\n` +
            `  local:    ${digestLocal}\n` +
            `  esperada: ${DIGEST_ESPERADO}`,
        }),
  }
}

/** ¿Se permite correr una imagen que no pudo verificarse? */
export function sePermiteSinVerificar(): boolean {
  return process.env[VARIABLE_PERMITIR_NO_VERIFICADA] === '1'
}
