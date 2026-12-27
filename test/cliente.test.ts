import { describe, expect, it } from 'vitest'
import WebSocket, { WebSocketServer } from 'ws'
import { ClienteDeSesion } from '../src/session/cliente'
import type { Mensaje } from '../src/contrato/tipos'

describe('cliente de sesion', () => {
  it('se autentica al conectar y entrega los mensajes recibidos', async () => {
    const recibidos: Mensaje[] = []
    const { url, cerrar } = await servidorDePrueba((socket) => {
      socket.on('message', (datos) => {
        const mensaje = JSON.parse(datos.toString()) as Mensaje
        if (mensaje.tipo === 'autenticar') {
          socket.send(
            JSON.stringify({
              tipo: 'autenticado',
              sesion_id: 'ses_1',
              mail: 'ana@alumnos.um.edu.ar',
              timestamp: new Date().toISOString(),
              payload: { sesion_id: 'ses_1', rol: 'Alumno', endpoints_permitidos: [] },
            }),
          )
        }
      })
    })

    const cliente = new ClienteDeSesion({
      url,
      credenciales: { key: 'EXAMEN', mail: 'ana@alumnos.um.edu.ar', contrasena: 'clave' },
      alMensaje: (mensaje) => recibidos.push(mensaje),
    })
    cliente.conectar()

    await esperar(() => recibidos.length === 1)
    expect(recibidos[0]?.tipo).toBe('autenticado')

    cliente.cerrar()
    await cerrar()
  })

  it('encola los mensajes si todavia no hay conexion y los envia al reconectar', async () => {
    const mensajesRecibidos: Mensaje[] = []
    const { url, cerrar } = await servidorDePrueba((socket) => {
      socket.on('message', (datos) => {
        const mensaje = JSON.parse(datos.toString()) as Mensaje
        mensajesRecibidos.push(mensaje)
        if (mensaje.tipo === 'autenticar') {
          socket.send(
            JSON.stringify({
              tipo: 'autenticado',
              sesion_id: 'ses_1',
              mail: 'ana@alumnos.um.edu.ar',
              timestamp: new Date().toISOString(),
              payload: { sesion_id: 'ses_1', rol: 'Alumno', endpoints_permitidos: [] },
            }),
          )
        }
      })
    })

    const cliente = new ClienteDeSesion({
      url,
      credenciales: { key: 'EXAMEN', mail: 'ana@alumnos.um.edu.ar', contrasena: 'clave' },
      alMensaje: () => undefined,
    })

    // Todavia no hay conexion: el mensaje queda en el buffer.
    cliente.enviar({
      tipo: 'hito',
      sesion_id: 'ses_1',
      mail: 'ana@alumnos.um.edu.ar',
      timestamp: new Date().toISOString(),
      payload: { hito: 'sesion_abierta', nombre: '' },
    })
    expect(cliente.mensajesPendientes).toBe(1)

    cliente.conectar()
    await esperar(() => mensajesRecibidos.some((m) => m.tipo === 'hito'))

    expect(mensajesRecibidos.some((m) => m.tipo === 'hito')).toBe(true)
    expect(cliente.mensajesPendientes).toBe(0)

    cliente.cerrar()
    await cerrar()
  })
})

async function servidorDePrueba(
  alConectar: (socket: WebSocket) => void,
): Promise<{ url: string; cerrar: () => Promise<void> }> {
  const wss = new WebSocketServer({ port: 0 })
  wss.on('connection', alConectar)
  await new Promise<void>((resolve) => wss.once('listening', () => resolve()))
  const direccion = wss.address()
  const puerto = typeof direccion === 'object' && direccion !== null ? direccion.port : 0
  return {
    url: `ws://127.0.0.1:${puerto}`,
    cerrar: () =>
      new Promise<void>((resolve) => {
        for (const cliente of wss.clients) cliente.close()
        wss.close(() => resolve())
      }),
  }
}

async function esperar(condicion: () => boolean, timeout = 3000): Promise<void> {
  const inicio = Date.now()
  while (!condicion()) {
    if (Date.now() - inicio > timeout) {
      throw new Error('Timeout esperando la condicion')
    }
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}
