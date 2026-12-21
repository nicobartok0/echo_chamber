import { describe, expect, it } from 'vitest'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { Contenedor } from '../src/contenedor'
import { PuenteDelDaemon, tokenAleatorio } from '../src/daemon'
import type { Mensaje } from '../src/contrato/tipos'

const ejecutar = promisify(execFile)

const PUERTO = 9399
const IMAGEN = process.env['ECHO_IMAGEN_CONTENEDOR'] ?? 'echo-chamber:latest'

async function imagenDisponible(): Promise<boolean> {
  try {
    await ejecutar('docker', ['image', 'inspect', IMAGEN])
    return true
  } catch {
    return false
  }
}

/** Escribe algo en el contenedor, como si el alumno tecleara. */
async function escribirEnElContenedor(nombre: string): Promise<void> {
  const guion = [
    'from Xlib import X, display',
    'from Xlib.ext import xtest',
    'd = display.Display(":1")',
    'for k in (43, 38, 32):',
    '    xtest.fake_input(d, X.KeyPress, k)',
    '    xtest.fake_input(d, X.KeyRelease, k)',
    'd.sync()',
  ].join('\n')
  await ejecutar('docker', ['exec', nombre, 'python3', '-c', guion])
}

/**
 * Integracion real: el puente de la app de Electron contra el daemon que
 * corre dentro del contenedor.
 *
 * Se saltea si la imagen no esta construida (por ejemplo, en el job de CI que
 * no construye el contenedor).
 */
describe('integracion: puente de Electron con el daemon del contenedor', () => {
  it('recibe los mensajes del daemon de verdad', async () => {
    if (!(await imagenDisponible())) {
      console.warn(`la imagen ${IMAGEN} no esta: se salta la prueba de integracion`)
      return
    }

    const recibidos: Mensaje[] = []
    const token = tokenAleatorio()
    const puente = new PuenteDelDaemon({
      puerto: PUERTO,
      token,
      alMensaje: (mensaje) => recibidos.push(mensaje),
    })

    const contenedor = new Contenedor({
      imagen: IMAGEN,
      nombre: 'echo-chamber-integracion',
      puertoPuente: PUERTO,
    })

    // Por si quedo un contenedor de una corrida anterior.
    await ejecutar('docker', ['rm', '-f', 'echo-chamber-integracion']).catch(() => undefined)

    try {
      const arranque = await contenedor.iniciar()
      expect(arranque.codigo, arranque.error).toBe(0)

      puente.conectar()

      const daemon = await contenedor.iniciarDaemon('ses_int', 'ana@alumnos.um.edu.ar', token)
      expect(daemon.codigo, daemon.error).toBe(0)

      // El daemon solo habla cuando pasa algo: hay que escribir algo.
      // Se espera a que arranque (tarda unos segundos) y se escribe varias
      // veces, por si la primera se pierde.
      await new Promise((resolve) => setTimeout(resolve, 5000))
      const limite = Date.now() + 40_000
      while (Date.now() < limite) {
        await escribirEnElContenedor(contenedor.nombre)
        await new Promise((resolve) => setTimeout(resolve, 2000))
        if (recibidos.some((m) => m.tipo === 'keystrokes')) break
      }

      expect(recibidos.length).toBeGreaterThan(0)
      const tipos = recibidos.map((m) => m.tipo)
      expect(tipos).toContain('keystrokes')
      for (const mensaje of recibidos) {
        expect(mensaje.sesion_id).toBe('ses_int')
      }
    } finally {
      puente.cerrar()
      await contenedor.detener()
    }
  }, 120_000)
})
