import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { cargarConfiguracion, leerArchivoDeConfiguracion } from '../src/config'

describe('configuración del chamber', () => {
  it('usa los valores por defecto si no hay nada', () => {
    const dir = mkdtempSync(join(tmpdir(), 'echo-config-'))
    try {
      const configuracion = cargarConfiguracion(dir)
      expect(configuracion.urlServidor).toBe('ws://127.0.0.1:8720')
      expect(configuracion.imagenContenedor).toBe('echo-chamber:latest')
      expect(configuracion.puertoPuente).toBe(9300)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('el archivo de configuración tiene prioridad sobre los valores por defecto', () => {
    const dir = mkdtempSync(join(tmpdir(), 'echo-config-'))
    try {
      writeFileSync(
        join(dir, 'config.json'),
        JSON.stringify({ servidor: 'ws://192.168.1.29:8720', puertoCodeServer: 9090 }),
        'utf-8',
      )
      const configuracion = cargarConfiguracion(dir)
      expect(configuracion.urlServidor).toBe('ws://192.168.1.29:8720')
      expect(configuracion.puertoCodeServer).toBe(9090)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('no se rompe si el archivo está mal escrito', () => {
    const dir = mkdtempSync(join(tmpdir(), 'echo-config-'))
    try {
      writeFileSync(join(dir, 'config.json'), '{ esto no es json', 'utf-8')
      expect(leerArchivoDeConfiguracion(dir)).toEqual({})
      expect(cargarConfiguracion(dir).urlServidor).toBe('ws://127.0.0.1:8720')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('la variable de entorno se usa cuando no hay archivo', () => {
    const dir = mkdtempSync(join(tmpdir(), 'echo-config-'))
    const anterior = process.env['ECHO_SERVIDOR_URL']
    process.env['ECHO_SERVIDOR_URL'] = 'ws://10.0.0.5:8720'
    try {
      expect(cargarConfiguracion(dir).urlServidor).toBe('ws://10.0.0.5:8720')
    } finally {
      if (anterior === undefined) delete process.env['ECHO_SERVIDOR_URL']
      else process.env['ECHO_SERVIDOR_URL'] = anterior
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
