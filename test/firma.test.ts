import { describe, expect, it } from 'vitest'
import { evaluarFirma, mensajeDeFirma } from '../src/session/firma'
import { reducir, SESION_INICIAL, type Sesion } from '../src/session/estado'

function sesionConPush(): Sesion {
  let sesion = reducir(SESION_INICIAL, {
    tipo: 'login-ok',
    sesion_id: 'ses_1',
    mail: 'ana@alumnos.um.edu.ar',
    rol: 'Alumno',
    reconexion: false,
  })
  sesion = reducir(sesion, { tipo: 'push-exitoso', repositorio: 'examen' })
  return sesion
}

const ESTADO_LIMPIO = { firmado: false, intentosDeSalida: 0, ultimoHito: 'repositorio_pusheado' }

describe('evaluarFirma', () => {
  it('firma cuando hubo push exitoso y la sesion esta limpia', () => {
    const resultado = evaluarFirma(sesionConPush(), 'examen', ESTADO_LIMPIO)
    expect(resultado.validado).toBe(true)
    expect(resultado.motivo).toBeNull()
  })

  it('no firma sin push previo', () => {
    const resultado = evaluarFirma(SESION_INICIAL, 'examen', ESTADO_LIMPIO)
    expect(resultado.validado).toBe(false)
    expect(resultado.motivo).toMatch(/push/i)
  })

  it('no firma un repositorio que no tiene push', () => {
    const resultado = evaluarFirma(sesionConPush(), 'otro', ESTADO_LIMPIO)
    expect(resultado.validado).toBe(false)
    expect(resultado.motivo).toMatch(/otro/)
  })

  it('no firma una sesion interrumpida', () => {
    let sesion = reducir(SESION_INICIAL, {
      tipo: 'login-ok',
      sesion_id: 'ses_1',
      mail: 'ana@alumnos.um.edu.ar',
      rol: 'Alumno',
      reconexion: true,
    })
    sesion = reducir(sesion, { tipo: 'push-exitoso', repositorio: 'examen' })

    const resultado = evaluarFirma(sesion, 'examen', ESTADO_LIMPIO)
    expect(resultado.validado).toBe(false)
    expect(resultado.motivo).toMatch(/interrumpida/)
  })

  it('no firma si hubo intentos de salir del entorno', () => {
    const resultado = evaluarFirma(sesionConPush(), 'examen', {
      ...ESTADO_LIMPIO,
      intentosDeSalida: 1,
    })
    expect(resultado.validado).toBe(false)
    expect(resultado.motivo).toMatch(/salir del entorno/)
  })

  it('no firma dos veces', () => {
    const resultado = evaluarFirma(sesionConPush(), 'examen', {
      ...ESTADO_LIMPIO,
      firmado: true,
    })
    expect(resultado.validado).toBe(false)
    expect(resultado.motivo).toMatch(/ya fue firmada/)
  })

  it('arma el mensaje de firma para el server', () => {
    const mensaje = mensajeDeFirma(sesionConPush(), 'examen', {
      validado: true,
      motivo: null,
    })
    expect(mensaje.tipo).toBe('firma')
    expect(mensaje.sesion_id).toBe('ses_1')
    if (mensaje.tipo === 'firma') {
      expect(mensaje.payload.validado).toBe(true)
      expect(mensaje.payload.repositorio).toBe('examen')
    }
  })
})
