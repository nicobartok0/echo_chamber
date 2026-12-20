import { describe, expect, it } from 'vitest'
import {
  mensajeDeFirma,
  puedeFirmar,
  puedeTrabajar,
  reducir,
  SESION_INICIAL,
  type Sesion,
} from '../src/session/estado'

function sesionAbierta(): Sesion {
  return reducir(SESION_INICIAL, {
    tipo: 'login-ok',
    sesion_id: 'ses_1',
    mail: 'ana@alumnos.um.edu.ar',
    rol: 'Alumno',
    reconexion: false,
  })
}

describe('estado de la sesion', () => {
  it('arranca sin sesion', () => {
    expect(SESION_INICIAL.fase).toBe('sin-sesion')
    expect(puedeTrabajar(SESION_INICIAL)).toBe(false)
  })

  it('abre la sesion con un login valido', () => {
    const sesion = sesionAbierta()
    expect(sesion.fase).toBe('abierta')
    expect(sesion.sesion_id).toBe('ses_1')
    expect(puedeTrabajar(sesion)).toBe(true)
  })

  it('una reconexion queda como interrumpida y no se puede firmar', () => {
    const sesion = reducir(SESION_INICIAL, {
      tipo: 'login-ok',
      sesion_id: 'ses_1',
      mail: 'ana@alumnos.um.edu.ar',
      rol: 'Alumno',
      reconexion: true,
    })
    expect(sesion.fase).toBe('interrumpida')
    expect(puedeFirmar(sesion, 'examen')).toEqual({
      ok: false,
      motivo: 'La sesion fue interrumpida: la entrega no es valida.',
    })
  })

  it('no se puede firmar sin push previo', () => {
    const resultado = puedeFirmar(sesionAbierta(), 'examen')
    expect(resultado.ok).toBe(false)
  })

  it('no se puede firmar un repositorio que no tiene push', () => {
    let sesion = sesionAbierta()
    sesion = reducir(sesion, { tipo: 'push-exitoso', repositorio: 'examen' })
    const resultado = puedeFirmar(sesion, 'otro-repo')
    expect(resultado.ok).toBe(false)
  })

  it('se puede firmar el repositorio con push exitoso', () => {
    let sesion = sesionAbierta()
    sesion = reducir(sesion, { tipo: 'push-exitoso', repositorio: 'examen' })
    expect(puedeFirmar(sesion, 'examen')).toEqual({ ok: true })
  })

  it('la firma deja la sesion cerrada', () => {
    let sesion = sesionAbierta()
    sesion = reducir(sesion, { tipo: 'push-exitoso', repositorio: 'examen' })
    sesion = reducir(sesion, {
      tipo: 'firma-enviada',
      repositorio: 'examen',
      validado: true,
    })
    expect(sesion.fase).toBe('firmada')
    expect(puedeFirmar(sesion, 'examen').ok).toBe(false)
  })

  it('una sesion expirada no se puede volver a abrir', () => {
    const sesion = reducir(SESION_INICIAL, {
      tipo: 'login-rechazado',
      codigo: 'sesion_expirada',
    })
    expect(sesion.fase).toBe('expirada')
    expect(puedeTrabajar(sesion)).toBe(false)
  })

  it('arma el mensaje de firma con el resultado de la validacion', () => {
    let sesion = sesionAbierta()
    sesion = reducir(sesion, { tipo: 'push-exitoso', repositorio: 'examen' })
    const mensaje = mensajeDeFirma(sesion, 'examen')

    expect(mensaje.tipo).toBe('firma')
    expect(mensaje.sesion_id).toBe('ses_1')
    if (mensaje.tipo === 'firma') {
      expect(mensaje.payload.validado).toBe(true)
      expect(mensaje.payload.repositorio).toBe('examen')
    }
  })
})
