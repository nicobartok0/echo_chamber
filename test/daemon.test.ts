import { describe, expect, it } from 'vitest'
import { createServer, type Server, type Socket } from 'node:net'
import { PuenteDelDaemon, tokenAleatorio } from '../src/daemon'
import type { Mensaje } from '../src/contrato/tipos'

/**
 * Servidor que hace de daemon: escucha y manda mensajes.
 * Es el espejo de contenedor/daemon/servidor.py.
 */
function daemonDePrueba(
  puerto: number,
  token: string,
  enviar: (socket: Socket) => void,
): Promise<{ servidor: Server; conexiones: Socket[] }> {
  const conexiones: Socket[] = []
  const servidor = createServer((socket) => {
    conexiones.push(socket)
    socket.setEncoding('utf-8')
    socket.once('data', (datos: string) => {
      const saludo = JSON.parse(datos.trim())
      if (saludo.token !== token) {
        socket.destroy()
        return
      }
      enviar(socket)
    })
  })
  return new Promise((resolve) => {
    servidor.listen(puerto, '127.0.0.1', () => resolve({ servidor, conexiones }))
  })
}

describe('PuenteDelDaemon', () => {
  it('recibe los mensajes del daemon y los reenvia', async () => {
    const recibidos: Mensaje[] = []
    const token = tokenAleatorio()
    const { servidor, conexiones } = await daemonDePrueba(9391, token, (socket) => {
      socket.write(
        JSON.stringify({
          tipo: 'keystrokes',
          sesion_id: 'ses_1',
          mail: 'ana@alumnos.um.edu.ar',
          timestamp: '2026-04-23T14:00:00.000Z',
          payload: { teclas: 'hola' },
        }) + '\n',
      )
    })

    const puente = new PuenteDelDaemon({
      puerto: 9391,
      token,
      alMensaje: (mensaje) => recibidos.push(mensaje),
    })
    puente.conectar()

    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(recibidos).toHaveLength(1)
    expect(recibidos[0]?.tipo).toBe('keystrokes')
    if (recibidos[0]?.tipo === 'keystrokes') {
      expect(recibidos[0].payload.teclas).toBe('hola')
    }

    for (const conexion of conexiones) conexion.destroy()
    puente.cerrar()
    await new Promise<void>((resolve) => servidor.close(() => resolve()))
  })

  it('acepta varios mensajes en un solo envio', async () => {
    const recibidos: Mensaje[] = []
    const token = tokenAleatorio()
    const mensaje = (tipo: string, payload: unknown) =>
      JSON.stringify({
        tipo,
        sesion_id: 'ses_1',
        mail: 'ana@alumnos.um.edu.ar',
        timestamp: '2026-04-23T14:00:00.000Z',
        payload,
      })
    const { servidor, conexiones } = await daemonDePrueba(9392, token, (socket) => {
      socket.write(mensaje('comando', { comando: 'ls', resultado: 'ok', codigo: 0 }) + '\n')
      socket.write(mensaje('hito', { hito: 'repositorio_clonado', nombre: 'examen' }) + '\n')
      socket.write(
        mensaje('evento', { evento: 'intento_alt_tab', severidad: 'sospechoso', detalle: 'x' }) +
          '\n',
      )
    })

    const puente = new PuenteDelDaemon({ puerto: 9392, token, alMensaje: (m) => recibidos.push(m) })
    puente.conectar()

    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(recibidos.map((m) => m.tipo)).toEqual(['comando', 'hito', 'evento'])

    for (const conexion of conexiones) conexion.destroy()
    puente.cerrar()
    await new Promise<void>((resolve) => servidor.close(() => resolve()))
  })

  it('descarta los mensajes que no cumplen el contrato', async () => {
    const recibidos: Mensaje[] = []
    const token = tokenAleatorio()
    const { servidor, conexiones } = await daemonDePrueba(9393, token, (socket) => {
      socket.write('esto no es json\n')
      socket.write(JSON.stringify({ tipo: 'inventado' }) + '\n')
      socket.write(
        JSON.stringify({
          tipo: 'hito',
          sesion_id: 'ses_1',
          mail: 'ana@alumnos.um.edu.ar',
          timestamp: '2026-04-23T14:00:00.000Z',
          payload: { hito: 'sesion_abierta', nombre: '' },
        }) + '\n',
      )
    })

    const puente = new PuenteDelDaemon({ puerto: 9393, token, alMensaje: (m) => recibidos.push(m) })
    puente.conectar()

    await new Promise((resolve) => setTimeout(resolve, 300))
    // Solo pasa el hito: los otros dos no cumplen el esquema.
    expect(recibidos).toHaveLength(1)
    expect(recibidos[0]?.tipo).toBe('hito')

    for (const conexion of conexiones) conexion.destroy()
    puente.cerrar()
    await new Promise<void>((resolve) => servidor.close(() => resolve()))
  })

  it('completa el id de sesion cuando el daemon no lo trae', async () => {
    const recibidos: Mensaje[] = []
    const token = tokenAleatorio()
    const { servidor, conexiones } = await daemonDePrueba(9394, token, (socket) => {
      socket.write(
        JSON.stringify({
          tipo: 'estado',
          sesion_id: null,
          mail: 'ana@alumnos.um.edu.ar',
          timestamp: '2026-04-23T14:00:00.000Z',
          payload: { estado: 'abierta' },
        }) + '\n',
      )
    })

    const puente = new PuenteDelDaemon({ puerto: 9394, token, alMensaje: (m) => recibidos.push(m) })
    puente.sesion = 'ses_99'
    puente.conectar()

    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(recibidos[0]?.sesion_id).toBe('ses_99')

    for (const conexion of conexiones) conexion.destroy()
    puente.cerrar()
    await new Promise<void>((resolve) => servidor.close(() => resolve()))
  })

  it('avisa cuando el daemon se conecta y se desconecta', async () => {
    const estados: boolean[] = []
    const token = tokenAleatorio()
    const { servidor, conexiones } = await daemonDePrueba(9395, token, () => undefined)

    const puente = new PuenteDelDaemon({
      puerto: 9395,
      token,
      alMensaje: () => undefined,
      alEstado: (conectado) => estados.push(conectado),
    })
    puente.conectar()

    await new Promise((resolve) => setTimeout(resolve, 200))
    for (const conexion of conexiones) conexion.destroy()
    await new Promise((resolve) => setTimeout(resolve, 300))

    expect(estados).toContain(true)
    expect(estados).toContain(false)

    puente.cerrar()
    await new Promise<void>((resolve) => servidor.close(() => resolve()))
  })

  it('no se conecta si el token no es el correcto', async () => {
    const recibidos: Mensaje[] = []
    const { servidor, conexiones } = await daemonDePrueba(9396, 'el-token-real', () => undefined)

    const puente = new PuenteDelDaemon({
      puerto: 9396,
      token: 'otro-token',
      alMensaje: (m) => recibidos.push(m),
    })
    puente.conectar()

    // El daemon cierra la conexion: el puente reintenta solo.
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(recibidos).toHaveLength(0)

    for (const conexion of conexiones) conexion.destroy()
    puente.cerrar()
    await new Promise<void>((resolve) => servidor.close(() => resolve()))
  })
})
