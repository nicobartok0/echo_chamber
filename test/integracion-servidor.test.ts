import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ClienteDeSesion } from '../src/session/cliente'
import type { Mensaje } from '../src/contrato/tipos'

/**
 * Integracion entre las dos mitades: el chamber autentica contra el Echo
 * Server real.
 *
 * Usa el codigo del repo hermano (echo_server), asi que se salta si no esta
 * disponible. En la CI, el job "Contenedor" lo clona y lo corre.
 */
const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const servidorPath = resolve(raiz, '..', 'echo_server', 'src', 'server', 'servidor.ts')
const hayServidor = existsSync(servidorPath)

describe('integracion: el chamber autentica contra el server real', () => {
  it('abre sesion y recibe sesion_id y ruleset', async () => {
    if (!hayServidor) {
      console.warn('el repo echo_server no esta disponible: se salta la prueba de integracion')
      return
    }

    const { abrirBase } = await import(resolve(raiz, '..', 'echo_server', 'src', 'db', 'base.ts'))
    const { crearAuspicio } = await import(
      resolve(raiz, '..', 'echo_server', 'src', 'db', 'auspicios.ts')
    )
    const { registrarUsuario } = await import(
      resolve(raiz, '..', 'echo_server', 'src', 'db', 'usuarios.ts')
    )
    const { crearServidor } = await import(servidorPath)

    const dir = mkdtempSync(join(tmpdir(), 'echo-integracion-'))
    const base = abrirBase(join(dir, 'echo.db'))
    registrarUsuario(base, {
      nombre: 'Ana',
      apellido: 'Gomez',
      mail: 'ana@alumnos.um.edu.ar',
      contrasena: 'clave',
    })
    const auspicio = crearAuspicio(base, {
      nombre: 'Examen de APIs',
      endpoints_permitidos: [{ host: 'api.um.edu.ar', prefijo_camino: '/v2' }],
    })

    const servidor = crearServidor({ puerto: 0, base })
    await new Promise<void>((resolve) => servidor.http.listen(0, () => resolve()))
    const url = `ws://127.0.0.1:${servidor.puerto()}`

    try {
      const recibidos: Mensaje[] = []
      const cliente = new ClienteDeSesion({
        url,
        credenciales: {
          key: auspicio.key,
          mail: 'ana@alumnos.um.edu.ar',
          contrasena: 'clave',
        },
        alMensaje: (mensaje) => recibidos.push(mensaje),
      })
      cliente.conectar()

      const limite = Date.now() + 5000
      while (recibidos.length === 0 && Date.now() < limite) {
        await new Promise<void>((hecho) => setTimeout(hecho, 50))
      }
      cliente.cerrar()

      expect(recibidos.length).toBeGreaterThan(0)
      const mensajeDeAutenticacion = recibidos[0]
      expect(mensajeDeAutenticacion?.tipo).toBe('autenticado')
      if (mensajeDeAutenticacion?.tipo === 'autenticado') {
        expect(typeof mensajeDeAutenticacion.payload.sesion_id).toBe('string')
        expect(mensajeDeAutenticacion.payload.endpoints_permitidos).toEqual([
          { host: 'api.um.edu.ar', prefijo_camino: '/v2' },
        ])
      }

      // El server tiene la sesion registrada.
      expect(servidor.sesiones.listar()).toHaveLength(1)
      expect(servidor.sesiones.listar()[0]?.mail).toBe('ana@alumnos.um.edu.ar')
    } finally {
      await servidor.cerrar()
      base.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
