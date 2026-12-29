import { describe, expect, it } from 'vitest'
import { Contenedor, type Corredor, type ResultadoComando } from '../src/contenedor'

function corredorFalso(respuestas: Record<string, ResultadoComando> = {}) {
  const llamadas: { comando: string; argumentos: string[] }[] = []
  const correr: Corredor = async (comando, argumentos) => {
    llamadas.push({ comando, argumentos })
    const clave = argumentos[0] ?? ''
    return respuestas[clave] ?? { codigo: 0, salida: '', error: '' }
  }
  return { correr, llamadas }
}

const OPCIONES = {
  imagen: 'echo-chamber:latest',
  nombre: 'echo-chamber-sesion',
  puertoPuente: 9300,
  puertoVnc: 5901,
  puertoNovnc: 6080,
  puertoCodeServer: 8080,
}

describe('Contenedor', () => {
  it('lo levanta con los flags que hacen falta y los puertos en localhost', async () => {
    const { correr, llamadas } = corredorFalso()
    const contenedor = new Contenedor(OPCIONES, correr)

    const resultado = await contenedor.iniciar()

    expect(resultado.codigo).toBe(0)
    expect(contenedor.vivo).toBe(true)

    const argumentos = llamadas[0]?.argumentos ?? []
    expect(argumentos).toContain('run')
    expect(argumentos).toContain('--cap-add=NET_ADMIN')
    expect(argumentos).toContain('seccomp=unconfined')
    // Los puertos se publican solo en 127.0.0.1.
    const publicaciones = argumentos.filter((a) => /^\d+\.\d+\.\d+\.\d+:\d+:\d+$/.test(a))
    expect(publicaciones.length).toBeGreaterThan(0)
    for (const publicacion of publicaciones) {
      expect(publicacion.startsWith('127.0.0.1:')).toBe(true)
    }
    expect(argumentos.at(-1)).toBe('echo-chamber:latest')
  })

  it('arranca el daemon dentro del contenedor con el destino del puente', async () => {
    const { correr, llamadas } = corredorFalso()
    const contenedor = new Contenedor(OPCIONES, correr)

    await contenedor.iniciarDaemon('ses_1', 'ana@alumnos.um.edu.ar', 'token-123')

    const argumentos = llamadas[0]?.argumentos ?? []
    expect(argumentos).toContain('exec')
    expect(argumentos).toContain('ECHO_PUERTE=9300')
    expect(argumentos).toContain('ECHO_TOKEN=token-123')
    expect(argumentos).toContain('ECHO_SESION_ID=ses_1')
    expect(argumentos).toContain('ECHO_MAIL=ana@alumnos.um.edu.ar')
    expect(argumentos.join(' ')).toContain('/opt/echo-daemon/monitor.py')
  })

  it('comprueba que la imagen este cargada', async () => {
    const { correr } = corredorFalso({
      image: { codigo: 1, salida: '', error: 'No such image' },
    })
    const contenedor = new Contenedor(OPCIONES, correr)
    expect(await contenedor.existe()).toBe(false)
  })

  it('marca el contenedor como muerto si el arranque falla', async () => {
    const { correr } = corredorFalso({
      run: { codigo: 125, salida: '', error: 'docker run failed' },
    })
    const contenedor = new Contenedor(OPCIONES, correr)
    const resultado = await contenedor.iniciar()
    expect(resultado.codigo).toBe(125)
    expect(contenedor.vivo).toBe(false)
  })

  it('lo destruye al detenerlo', async () => {
    const { correr, llamadas } = corredorFalso()
    const contenedor = new Contenedor(OPCIONES, correr)

    await contenedor.iniciar()
    await contenedor.detener()

    expect(contenedor.vivo).toBe(false)
    const argumentos = llamadas.at(-1)?.argumentos ?? []
    expect(argumentos).toEqual(['rm', '-f', 'echo-chamber-sesion'])
  })
})
