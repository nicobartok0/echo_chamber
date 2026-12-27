import type { CodigoError, Mensaje } from '../contrato/tipos'

export type FaseSesion =
  'sin-sesion' | 'abierta' | 'interrumpida' | 'expirada' | 'firmada' | 'cerrada'

export interface Sesion {
  fase: FaseSesion
  sesion_id: string | null
  mail: string | null
  rol: 'Alumno' | 'Profesor' | null
  /** Ultimo hito recibido del chamber (o enviado al server). */
  ultimo_hito: string | null
  /** Repositorio con push exitoso: es el unico que se puede firmar. */
  repositorioConPush: string | null
  /** Hubo un push exitoso de ese repositorio. */
  tienePush: boolean
  /** Motivo por el que la entrega no seria valida, si aplica. */
  motivoInvalida: string | null
}

export type EventoSesion =
  | {
      tipo: 'login-ok'
      sesion_id: string
      mail: string
      rol: 'Alumno' | 'Profesor'
      reconexion: boolean
    }
  | { tipo: 'login-rechazado'; codigo: CodigoError }
  | { tipo: 'hito'; hito: string; nombre: string }
  | { tipo: 'push-exitoso'; repositorio: string }
  | { tipo: 'firma-enviada'; repositorio: string; validado: boolean }
  | { tipo: 'cerrada-por-el-alumno' }
  | { tipo: 'ventana-expirada' }

export const SESION_INICIAL: Sesion = {
  fase: 'sin-sesion',
  sesion_id: null,
  mail: null,
  rol: null,
  ultimo_hito: null,
  repositorioConPush: null,
  tienePush: false,
  motivoInvalida: null,
}

/**
 * Reducer del estado de la sesion del chamber.
 * Es pura: no toca disco ni red, para poder testearla sola.
 */
export function reducir(estado: Sesion, evento: EventoSesion): Sesion {
  switch (evento.tipo) {
    case 'login-ok': {
      return {
        ...estado,
        fase: evento.reconexion ? 'interrumpida' : 'abierta',
        sesion_id: evento.sesion_id,
        mail: evento.mail,
        rol: evento.rol,
        motivoInvalida: evento.reconexion
          ? 'El alumno salio de la sesion y volvio a entrar.'
          : null,
      }
    }

    case 'login-rechazado': {
      return {
        ...estado,
        fase: evento.codigo === 'sesion_expirada' ? 'expirada' : 'sin-sesion',
        motivoInvalida: evento.codigo,
      }
    }

    case 'hito': {
      return { ...estado, ultimo_hito: evento.hito }
    }

    case 'push-exitoso': {
      return {
        ...estado,
        ultimo_hito: 'repositorio_pusheado',
        repositorioConPush: evento.repositorio,
        tienePush: true,
      }
    }

    case 'firma-enviada': {
      return { ...estado, fase: evento.validado ? 'firmada' : 'cerrada' }
    }

    case 'cerrada-por-el-alumno': {
      return { ...estado, fase: 'cerrada' }
    }

    case 'ventana-expirada': {
      return { ...estado, fase: 'expirada' }
    }
  }
}

/** El alumno puede seguir trabajando mientras la sesion esta viva. */
export function puedeTrabajar(estado: Sesion): boolean {
  return estado.fase === 'abierta' || estado.fase === 'interrumpida'
}

/**
 * El comando sign solo firma si hubo un push exitoso del repositorio que se firma
 * y la sesion no sufrio interrupciones.
 */
export function puedeFirmar(
  estado: Sesion,
  repositorio: string,
): { ok: true } | { ok: false; motivo: string } {
  if (estado.fase === 'firmada' || estado.fase === 'cerrada') {
    return { ok: false, motivo: 'La sesion ya se cerro.' }
  }
  if (estado.fase === 'expirada') {
    return { ok: false, motivo: 'La ventana de gracia de 20 minutos ya vencio.' }
  }
  if (estado.fase === 'interrumpida') {
    return { ok: false, motivo: 'La sesion fue interrumpida: la entrega no es valida.' }
  }
  if (!estado.tienePush) {
    return { ok: false, motivo: 'Todavia no hay ningun push exitoso.' }
  }
  if (estado.repositorioConPush !== repositorio) {
    return {
      ok: false,
      motivo:
        `El ultimo push exitoso fue de "${estado.repositorioConPush ?? 'ninguno'}", ` +
        `no de "${repositorio}".`,
    }
  }
  return { ok: true }
}

export function mensajeDeFirma(estado: Sesion, repositorio: string): Mensaje {
  const validado = puedeFirmar(estado, repositorio).ok
  return {
    tipo: 'firma',
    sesion_id: estado.sesion_id,
    mail: estado.mail ?? '',
    timestamp: new Date().toISOString(),
    payload: {
      validado,
      repositorio,
      motivo: validado ? null : (estado.motivoInvalida ?? 'sin push previo'),
    },
  }
}
