import Ajv, { type Schema } from 'ajv'
import esquema from '../../shared/esquemas/mensaje.schema.json'
import type { Mensaje } from './tipos'

const ajv = new Ajv({ allErrors: true, strict: false })
const validarEsquema = ajv.compile(esquema as Schema)

export type ResultadoValidacion = { ok: true; mensaje: Mensaje } | { ok: false; errores: string[] }

/**
 * Valida un mensaje contra el esquema del contrato compartido.
 * Un mensaje que no cumple el esquema nunca debe salir a la red.
 */
export function validarMensaje(candidato: unknown): ResultadoValidacion {
  if (validarEsquema(candidato)) {
    return { ok: true, mensaje: candidato as Mensaje }
  }
  return {
    ok: false,
    errores: (validarEsquema.errors ?? []).map((error) => {
      const donde = error.instancePath === '' ? 'raiz' : error.instancePath
      return `${donde}: ${error.message ?? 'no cumple el esquema'}`
    }),
  }
}
