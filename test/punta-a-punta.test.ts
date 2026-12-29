import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { ClienteDeSesion } from '../src/session/cliente'
import { Contenedor } from '../src/contenedor'
import { PuenteDelDaemon, tokenAleatorio } from '../src/daemon'
import { evaluarFirma } from '../src/session/firma'
import { reducir, SESION_INICIAL, type Sesion } from '../src/session/estado'
import type { Mensaje } from '../src/contrato/tipos'

const ejecutar = promisify(execFile)

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const servidorPath = resolve(raiz, '..', 'echo_server', 'src', 'server', 'servidor.ts')
const hayServidor = existsSync(servidorPath)
const IMAGEN = process.env['ECHO_IMAGEN_CONTENEDOR'] ?? 'echo-chamber:latest'

/** Espera a que el contenedor este listo (code-server respondiendo). */
async function esperarElContenedorListo(timeout = 90_000): Promise<void> {
  const limite = Date.now() + timeout
  while (Date.now() < limite) {
    try {
      const respuesta = await fetch('http://127.0.0.1:9390/healthz', {
        signal: AbortSignal.timeout(2000),
      })
      if (respuesta.ok) return
    } catch {
      // Todavia no esta.
    }
    await new Promise((hecho) => setTimeout(hecho, 1000))
  }
  throw new Error('el contenedor no quedo listo a tiempo')
}

/** Ejecuta comandos en la terminal del alumno (dentro del contenedor). */
async function ejecutarEnLaTerminal(comandos: string[]): Promise<void> {
  const proceso = spawn(
    'docker',
    [
      'exec',
      '-i',
      'echo-chamber-punta-a-punta',
      'su',
      'alumno',
      '-c',
      'ECHO_COMANDOS_LOG=/run/echo/comandos.log bash -i',
    ],
    { stdio: ['pipe', 'pipe', 'pipe'] },
  )
  await new Promise((hecho) => setTimeout(hecho, 1500))
  for (const comando of comandos) {
    proceso.stdin?.write(comando + '\n')
    await new Promise((hecho) => setTimeout(hecho, 900))
  }
  proceso.stdin?.write('exit\n')
  await new Promise((hecho) => setTimeout(hecho, 800))
  proceso.kill()
}

/**
 * Punta a punta: el profesor auspicia un examen, el alumno entra, trabaja en
 * el contenedor, hace push, firma, y el profesor tiene la evidencia.
 *
 * Usa el codigo real del Echo Server (repo hermano) y un contenedor real con
 * el daemon adentro. Se salta si el repo hermano o la imagen no estan.
 */
describe('punto a punta: entrar, trabajar, firmar y dejar la evidencia', () => {
  it('el ciclo completo del alumno', async () => {
    if (!hayServidor) {
      console.warn('el repo echo_server no esta: se salta la prueba de punta a punta')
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

    // --- el profesor prepara el examen ---------------------------------
    const dir = mkdtempSync(join(tmpdir(), 'echo-punta-a-punta-'))
    const base = abrirBase(join(dir, 'echo.db'))
    registrarUsuario(base, {
      nombre: 'Docente',
      apellido: 'Titular',
      mail: 'profesor@um.edu.ar',
      contrasena: 'clave',
    })
    registrarUsuario(base, {
      nombre: 'Ana',
      apellido: 'Gomez',
      mail: 'ana@alumnos.um.edu.ar',
      contrasena: 'clave',
    })
    const auspicio = crearAuspicio(base, { nombre: 'Examen de Funciones' })
    const reservorio = join(dir, 'reservorio')

    const servidor = crearServidor({ puerto: 0, base, reservorio })
    await new Promise<void>((hecho) => servidor.http.listen(0, () => hecho()))
    const url = `ws://127.0.0.1:${servidor.puerto()}`

    const contenedor = new Contenedor({
      imagen: IMAGEN,
      nombre: 'echo-chamber-punta-a-punta',
      puertoPuente: 9397,
      puertoCodeServer: 9390,
    })
    const token = tokenAleatorio()
    // El puente hace lo que hace la app: actualizar el estado local y
    // reenviar los mensajes al server.
    const puente = new PuenteDelDaemon({
      puerto: 9397,
      token,
      alMensaje: (mensaje) => {
        recibidosDelDaemon.push(mensaje)
        if (mensaje.tipo === 'hito' && mensaje.payload.hito === 'repositorio_pusheado') {
          sesionDelAlumno = reducir(sesionDelAlumno, {
            tipo: 'push-exitoso',
            repositorio: mensaje.payload.nombre,
          })
        }
        cliente?.enviar(mensaje)
      },
    })

    let cliente: ClienteDeSesion | null = null
    const errores: string[] = []
    let diagnostico = ''
    const recibidosDelDaemon: Mensaje[] = []
    let sesionDelAlumno: Sesion = SESION_INICIAL

    try {
      // --- el alumno entra ---------------------------------------------
      const recibidos: Mensaje[] = []
      let sesion: Sesion = sesionDelAlumno
      const intentosDeSalida = 0

      cliente = new ClienteDeSesion({
        url,
        credenciales: {
          key: auspicio.key,
          mail: 'ana@alumnos.um.edu.ar',
          contrasena: 'clave',
        },
        alMensaje: (mensaje) => {
          recibidos.push(mensaje)
          if (mensaje.tipo === 'autenticado') {
            sesion = reducir(sesion, {
              tipo: 'login-ok',
              sesion_id: mensaje.payload.sesion_id,
              mail: mensaje.mail,
              rol: mensaje.payload.rol,
              reconexion: false,
            })
          }
          sesionDelAlumno = sesion
        },
      })
      cliente.conectar()

      const limite = Date.now() + 15_000
      while (recibidos.length === 0 && Date.now() < limite) {
        await new Promise((hecho) => setTimeout(hecho, 100))
      }
      expect(recibidos[0]?.tipo, 'el chamber no logro autenticarse').toBe('autenticado')

      // --- el contenedor y el daemon -----------------------------------
      await ejecutar('docker', ['rm', '-f', 'echo-chamber-punta-a-punta']).catch(() => undefined)
      const arranque = await contenedor.iniciar()
      expect(arranque.codigo, arranque.error).toBe(0)

      // El contenedor tarda en levantarse (display, code-server, proxy).
      await esperarElContenedorListo()

      puente.conectar()
      const daemon = await contenedor.iniciarDaemon(
        (recibidos[0]?.payload as { sesion_id: string }).sesion_id,
        'ana@alumnos.um.edu.ar',
        token,
      )
      expect(daemon.codigo, daemon.error).toBe(0)

      // --- el alumno trabaja: un repo local y un push ------------------
      // En una terminal de verdad (con el hook del shell), como el alumno.
      await ejecutarEnLaTerminal([
        'cd /home/alumno/workspace',
        'rm -rf origen trabajo',
        'git init --bare origen',
        'git clone origen trabajo',
        'cd trabajo',
        'git config user.email ana@alumnos.um.edu.ar',
        'git config user.name Ana',
        'echo "print(1)" > solucion.py',
        'git add solucion.py',
        'git commit -m "primero"',
        'git push origin HEAD:main',
      ])

      // El daemon ve el push y reporta el hito.
      const limitePush = Date.now() + 30_000
      while (
        !recibidos.some((m) => m.tipo === 'hito' && m.payload.hito === 'repositorio_pusheado') &&
        Date.now() < limitePush
      ) {
        await new Promise((hecho) => setTimeout(hecho, 200))
      }
      // El log del daemon, para poder diagnosticar.
      const logDelDaemon = await ejecutar('docker', [
        'exec',
        'echo-chamber-punta-a-punta',
        'sh',
        '-c',
        'cat /tmp/daemon.log 2>/dev/null | tail -25; echo ---LOG DE COMANDOS---; tail -10 /run/echo/comandos.log',
      ]).catch(() => ({ stdout: '(sin log)' }))
      diagnostico = logDelDaemon.stdout
      const pushRegistrado = recibidosDelDaemon.some(
        (m) => m.tipo === 'hito' && m.payload.hito === 'repositorio_pusheado',
      )
      if (!pushRegistrado) errores.push('el daemon no detecto el push')

      // --- el alumno teclea (el keylogger lo ve) ----------------------
      await ejecutar('docker', [
        'exec',
        'echo-chamber-punta-a-punta',
        'python3',
        '-c',
        [
          'from Xlib import X, display',
          'from Xlib.ext import xtest',
          'd = display.Display(":1")',
          'for k in (43, 38, 32, 46):',
          '    xtest.fake_input(d, X.KeyPress, k)',
          '    xtest.fake_input(d, X.KeyRelease, k)',
          'd.sync()',
        ].join('\n'),
      ]).catch(() => undefined)
      await new Promise((hecho) => setTimeout(hecho, 3000))

      // --- el alumno firma ---------------------------------------------
      const nombreRepo = 'origen'
      const evaluacion = evaluarFirma(sesionDelAlumno, nombreRepo, {
        firmado: false,
        intentosDeSalida,
        ultimoHito: 'repositorio_pusheado',
      })
      if (!evaluacion.validado) {
        errores.push(`la firma no fue valida: ${evaluacion.motivo}`)
      }

      // --- el server recibe la firma -----------------------------------
      cliente.enviar({
        tipo: 'firma',
        sesion_id: sesionDelAlumno.sesion_id,
        mail: 'ana@alumnos.um.edu.ar',
        timestamp: new Date().toISOString(),
        payload: {
          validado: evaluacion.validado,
          repositorio: nombreRepo,
          motivo: evaluacion.motivo,
        },
      })

      await new Promise((hecho) => setTimeout(hecho, 1500))

      // --- el profesor tiene la evidencia ------------------------------
      const sesiones = servidor.sesiones.listar()
      const delAlumno = sesiones.find((s: { mail: string }) => s.mail === 'ana@alumnos.um.edu.ar')
      if (!delAlumno) {
        errores.push('el server no tiene la sesion del alumno')
      } else {
        if (delAlumno.firma?.validado !== true) {
          errores.push('la sesion no quedo firmada')
        }
        if (!delAlumno.hitos.includes('repositorio_pusheado')) {
          errores.push(`faltan hitos: ${delAlumno.hitos.join(', ')}`)
        }
      }

      const carpeta = join(reservorio, 'Examen_de_Funciones', 'GOMEZ_ANA')
      if (!existsSync(join(carpeta, 'sesion.json'))) {
        errores.push(`no se escribio el sesion.json en ${carpeta}`)
      } else {
        const sesionJson = JSON.parse(readFileSync(join(carpeta, 'sesion.json'), 'utf-8')) as {
          firma?: { validado: boolean }
        }
        if (sesionJson.firma?.validado !== true) {
          errores.push('el sesion.json no tiene la firma valida')
        }
      }
      if (!existsSync(join(carpeta, 'keylog.txt'))) {
        errores.push('no se escribio el keylog')
      }
    } finally {
      cliente?.cerrar()
      puente.cerrar()
      await contenedor.detener()
      await servidor.cerrar()
      base.close()
      rmSync(dir, { recursive: true, force: true })
    }

    if (errores.length > 0) {
      throw new Error(`faltaron pasos del ciclo: ${errores.join(' | ')}\n${diagnostico}`)
    }
  }, 240_000)
})
