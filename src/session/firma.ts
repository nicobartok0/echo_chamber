import type { Mensaje } from '../contrato/tipos'
import { puedeFirmar, type Sesion } from './estado'

/**
 * El chamber decide si una entrega es valida.
 *
 * La firma es valida si:
 *   - hubo un push exitoso del repositorio que se firma,
 *   - la sesion no se interrumpio (el alumno no salio y volvio),
 *   - no hubo intentos de salir del entorno.
 *
 * Ver docs/specs/003_validacion.md.
 */

export interface EstadoDeFirma {
  /** Se firmo alguna vez en esta sesion? */
  firmado: boolean
  /** Hubo intentos de salir del entorno (alt+tab, alt+F4, ...)? */
  intentosDeSalida: number
  /** Ultimo hito recibido. */
  ultimoHito: string | null
}

export interface ResultadoDeFirma {
  validado: boolean
  motivo: string | null
}

export function evaluarFirma(
  sesion: Sesion,
  repositorio: string,
  estado: EstadoDeFirma,
): ResultadoDeFirma {
  if (estado.firmado) {
    return { validado: false, motivo: 'La entrega ya fue firmada.' }
  }

  if (estado.intentosDeSalida > 0) {
    return {
      validado: false,
      motivo: 'El alumno intentó salir del entorno durante la sesión.',
    }
  }

  const evaluacion = puedeFirmar(sesion, repositorio)
  if (!evaluacion.ok) {
    return { validado: false, motivo: evaluacion.motivo }
  }

  return { validado: true, motivo: null }
}

/** El mensaje de firma que va al Echo Server. */
export function mensajeDeFirma(
  sesion: Sesion,
  repositorio: string,
  resultado: ResultadoDeFirma,
): Mensaje {
  return {
    tipo: 'firma',
    sesion_id: sesion.sesion_id,
    mail: sesion.mail ?? '',
    timestamp: new Date().toISOString(),
    payload: {
      validado: resultado.validado,
      repositorio,
      motivo: resultado.motivo,
    },
  }
}
