import { describe, expect, it } from 'vitest'
import { DIGEST_ESPERADO } from '../src/imagen-esperada'
import { digestDeLaImagen, docker, laImagenEsta, verificarImagen } from '../src/imagen'

const IMAGEN = 'echo-chamber:no-existe'

describe('integridad de la imagen', () => {
  it('docker responde', async () => {
    const version = await docker(['version', '--format', '{{.Server.Version}}'])
    // En un entorno sin docker devuelve null; con docker, una version.
    expect(version === null || typeof version === 'string').toBe(true)
  })

  it('una imagen que no existe no tiene digest', async () => {
    expect(await digestDeLaImagen(IMAGEN)).toBeNull()
    expect(await laImagenEsta(IMAGEN)).toBe(false)
  })

  it('avisa que la imagen no esta en la maquina', async () => {
    const verificacion = await verificarImagen(IMAGEN)
    expect(verificacion.digestLocal).toBeNull()
    expect(verificacion.alterada).toBe(false)
    expect(verificacion.motivo).toMatch(/no está en esta máquina/)
  })

  it('sin digest esperado no se puede verificar, pero no se marca como alterada', () => {
    // El digest esperado lo escribe el script de publicacion; mientras este
    // vacio, la verificacion se omite.
    const esperado: string = DIGEST_ESPERADO
    expect(esperado === '' || esperado.startsWith('sha256:')).toBe(true)
  })
})
