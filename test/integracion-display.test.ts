import { describe, expect, it } from 'vitest'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import WebSocket from 'ws'
import { Contenedor } from '../src/contenedor'

const ejecutar = promisify(execFile)

const PUERTO_VNC = 5901
const PUERTO_NOVNC = 6080
// Distinto del del test del puente: los tests corren en paralelo.
const PUERTO_PUENTE = 9398
const IMAGEN = process.env['ECHO_IMAGEN_CONTENEDOR'] ?? 'echo-chamber:latest'

async function imagenDisponible(): Promise<boolean> {
  try {
    await ejecutar('docker', ['image', 'inspect', IMAGEN])
    return true
  } catch {
    return false
  }
}

/**
 * El alumno ve el display del contenedor por VNC. Esta prueba verifica que el
 * camino completo funciona: el host entra por websockify y habla RFB con el
 * servidor VNC del contenedor.
 */
describe('integracion: el display del contenedor por VNC', () => {
  it('el cliente VNC recibe el saludo del servidor', async () => {
    if (!(await imagenDisponible())) {
      console.warn(`la imagen ${IMAGEN} no esta: se salta la prueba`)
      return
    }

    const contenedor = new Contenedor({
      imagen: IMAGEN,
      nombre: 'echo-chamber-display',
      puertoPuente: PUERTO_PUENTE,
      puertoVnc: PUERTO_VNC,
      puertoNovnc: PUERTO_NOVNC,
    })

    await ejecutar('docker', ['rm', '-f', 'echo-chamber-display']).catch(() => undefined)

    try {
      const arranque = await contenedor.iniciar()
      expect(arranque.codigo, arranque.error).toBe(0)

      // El display del contenedor tarda unos segundos en levantarse.
      let saludo = ''
      const limite = Date.now() + 60_000
      while (!saludo && Date.now() < limite) {
        await new Promise((resolve) => setTimeout(resolve, 1000))
        try {
          saludo = await leerSaludoRfb()
        } catch {
          saludo = ''
        }
      }

      expect(saludo.length, 'no se pudo hablar RFB con el display del contenedor').toBeGreaterThan(
        0,
      )
      expect(saludo).toMatch(/^RFB \d{3}\.\d{3}/)
    } finally {
      await contenedor.detener()
    }
  }, 180_000)
})

/** Lee el primer mensaje del protocolo RFB (la version del servidor). */
function leerSaludoRfb(): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${PUERTO_NOVNC}/`)
    const terminar = (error?: Error) => {
      socket.close()
      if (error) reject(error)
    }
    socket.on('open', () => undefined)
    socket.on('message', (datos) => {
      terminar()
      resolve(datos.toString())
    })
    socket.on('error', (error) => terminar(error))
    setTimeout(() => terminar(new Error('timeout')), 5000)
  })
}
