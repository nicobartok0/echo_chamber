import { describe, expect, it } from 'vitest'
import ejemplos from '../shared/esquemas/ejemplos.json'
import { validarMensaje } from '../src/contrato/validar'

describe('validarMensaje', () => {
  it('acepta todos los mensajes de ejemplo del contrato', () => {
    for (const [tipo, mensaje] of Object.entries(ejemplos)) {
      const resultado = validarMensaje(mensaje)
      expect(resultado.ok, `${tipo} deberia ser valido: ${JSON.stringify(resultado)}`).toBe(true)
    }
  })

  it('rechaza un tipo de mensaje desconocido', () => {
    const resultado = validarMensaje({ ...ejemplos.hito, tipo: 'inventado' })
    expect(resultado.ok).toBe(false)
  })

  it('rechaza un sobre sin los campos obligatorios', () => {
    const { mail: _mail, ...sinMail } = ejemplos.hito
    const resultado = validarMensaje(sinMail)
    expect(resultado.ok).toBe(false)
  })

  it('rechaza un payload con campos que faltan', () => {
    const resultado = validarMensaje({ ...ejemplos.hito, payload: { hito: 'sesion_abierta' } })
    expect(resultado.ok).toBe(false)
  })

  it('rechaza un payload con campos de mas', () => {
    const resultado = validarMensaje({
      ...ejemplos.hito,
      payload: { ...ejemplos.hito.payload, inventado: true },
    })
    expect(resultado.ok).toBe(false)
  })

  it('rechaza una severidad que no existe', () => {
    const resultado = validarMensaje({
      ...ejemplos.evento,
      payload: { ...ejemplos.evento.payload, severidad: 'gravisimo' },
    })
    expect(resultado.ok).toBe(false)
  })
})
