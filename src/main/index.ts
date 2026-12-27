import { app, BrowserWindow, ipcMain } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { cargarConfiguracion, type Configuracion } from '../config'
import { Contenedor, type ReglaAcceso } from '../contenedor'
import { PuenteDelDaemon, tokenAleatorio } from '../daemon'
import { ClienteDelHelper } from '../helper/cliente'
import {
  aplicarTodas as aplicarPoliticas,
  quitarTodas as quitarPoliticas,
} from '../helper/politicas'
import { clasificar } from '../monitor/clasificador'
import { ClienteDeSesion } from '../session/cliente'
import { cargarSesion, guardarSesion } from '../session/persistencia'
import { reducir, SESION_INICIAL, type Sesion } from '../session/estado'

let ventana: BrowserWindow | null = null
let cliente: ClienteDeSesion | null = null
let sesion: Sesion = SESION_INICIAL
let contenedor: Contenedor | null = null
const helper = new ClienteDelHelper({
  alAviso: (aviso) => {
    // El helper avisa de los intentos de salirse del chamber.
    ventana?.webContents.send('chamber:aviso', {
      titulo: 'Intento de salir del entorno',
      detalle: aviso.detalle,
      nivel: 'aviso',
    })
    reenviarAlServer({
      tipo: 'evento',
      sesion_id: sesion.sesion_id,
      mail: sesion.mail ?? '',
      timestamp: aviso.timestamp,
      payload: {
        evento: aviso.evento,
        severidad: aviso.severidad,
        detalle: aviso.detalle,
      },
    })
  },
  alEstado: (conectado) => {
    console.log(`[chamber] helper de Windows ${conectado ? 'conectado' : 'desconectado'}`)
  },
})

let configuracion: Configuracion
let puente: PuenteDelDaemon
/** Token que el daemon exige: evita que otro contenedor se conecte. */
const tokenDelPuente = tokenAleatorio()

function rutaPreload(): string {
  const mjs = join(__dirname, '../preload/index.mjs')
  return existsSync(mjs) ? mjs : join(__dirname, '../preload/index.js')
}

function rutaDeLaSesion(): string {
  return join(app.getPath('userData'), 'sesion.json')
}

async function crearVentana(): Promise<void> {
  ventana = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    title: 'Echo Chamber',
    webPreferences: {
      preload: rutaPreload(),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  ventana.on('ready-to-show', () => ventana?.show())
  await ventana.loadFile(join(__dirname, '../renderer/index.html'))
}

/** Cierra el contenedor de la sesion (lo destruye con su home). */
async function detenerContenedor(): Promise<void> {
  if (!contenedor) return
  const actual = contenedor
  contenedor = null
  const resultado = await actual.detener()
  if (resultado.codigo !== 0) {
    console.error('[chamber] no se pudo detener el contenedor:', resultado.error.trim())
  }
}

/** Levanta el contenedor de trabajo y arranca el daemon monitor adentro. */
async function levantarContenedor(
  sesionId: string,
  mail: string,
  endpointsPermitidos: ReglaAcceso[],
): Promise<void> {
  if (contenedor) return

  contenedor = new Contenedor({
    imagen: configuracion.imagenContenedor,
    nombre: configuracion.nombreContenedor,
    puertoPuente: configuracion.puertoPuente,
    puertoVnc: configuracion.puertoVnc,
    puertoNovnc: configuracion.puertoNovnc,
    puertoCodeServer: configuracion.puertoCodeServer,
    endpointsPermitidos,
  })

  if (!(await contenedor.existe())) {
    console.error(
      '[chamber] la imagen del contenedor no esta cargada:',
      configuracion.imagenContenedor,
    )
    contenedor = null
    return
  }

  const arranque = await contenedor.iniciar()
  if (arranque.codigo !== 0) {
    console.error('[chamber] no se pudo levantar el contenedor:', arranque.error.trim())
    contenedor = null
    return
  }
  console.log('[chamber] contenedor levantado')

  const daemon = await contenedor.iniciarDaemon(sesionId, mail, tokenDelPuente)
  if (daemon.codigo !== 0) {
    console.error('[chamber] no se pudo arrancar el daemon:', daemon.error.trim())
  } else {
    console.log('[chamber] daemon monitor arrancado')
  }

  ventana?.webContents.send('contenedor:estado', { vivo: true })
  ventana?.webContents.send('sesion:lista', true)
}

/** Manda al server un mensaje que vino del daemon. */
function reenviarAlServer(mensaje: Parameters<ClienteDeSesion['enviar']>[0]): void {
  if (!cliente) return
  cliente.enviar(mensaje)
}

function conectarSesion(credenciales: { key: string; mail: string; contrasena: string }): void {
  // Si hay una sesion guardada del mismo alumno, se intenta reanudar
  // (ventana de gracia de 20 minutos).
  const guardada = cargarSesion(rutaDeLaSesion())
  const reanudar =
    guardada && guardada.mail === credenciales.mail && guardada.key === credenciales.key
      ? guardada.sesion_id
      : null

  cliente = new ClienteDeSesion({
    url: configuracion.urlServidor,
    credenciales: { ...credenciales, sesion_id: reanudar },
    alEstado: (estado) => {
      ventana?.webContents.send('sesion:estado', estado)
    },
    alMensaje: (mensaje) => {
      if (mensaje.tipo === 'autenticado') {
        sesion = reducir(sesion, {
          tipo: 'login-ok',
          sesion_id: mensaje.payload.sesion_id,
          mail: mensaje.mail,
          rol: mensaje.payload.rol,
          reconexion: reanudar !== null,
        })
        puente.sesion = mensaje.payload.sesion_id
        guardarSesion(rutaDeLaSesion(), {
          sesion_id: mensaje.payload.sesion_id,
          mail: mensaje.mail,
          key: credenciales.key,
          guardada_en: new Date().toISOString(),
        })
        void levantarContenedor(
          mensaje.payload.sesion_id,
          mensaje.mail,
          mensaje.payload.endpoints_permitidos as ReglaAcceso[],
        )
      }
      if (mensaje.tipo === 'error') {
        sesion = reducir(sesion, { tipo: 'login-rechazado', codigo: mensaje.payload.codigo })
        ventana?.webContents.send('sesion:error', {
          codigo: mensaje.payload.codigo,
          mensaje: mensaje.payload.mensaje,
        })
      }
      if (mensaje.tipo === 'estado' && mensaje.payload.estado === 'cerrada') {
        void detenerContenedor()
      }
      ventana?.webContents.send('sesion:mensaje', mensaje)
    },
  })
  cliente.conectar()
}

app.whenReady().then(async () => {
  configuracion = cargarConfiguracion()

  // El puente con el daemon monitor: la app se conecta al puerto publicado
  // del contenedor. Reintenta solo, porque el daemon arranca después.
  puente = new PuenteDelDaemon({
    puerto: configuracion.puertoPuente,
    token: tokenDelPuente,
    alMensaje: (mensaje) => reenviarAlServer(mensaje),
    alEstado: (conectado) => {
      console.log(`[chamber] daemon monitor ${conectado ? 'conectado' : 'desconectado'}`)
      ventana?.webContents.send('daemon:estado', conectado)
    },
  })
  puente.conectar()
  console.log(`[chamber] puente del daemon en 127.0.0.1:${configuracion.puertoPuente}`)

  ipcMain.handle(
    'sesion:entrar',
    (_evento, credenciales: { key: string; mail: string; contrasena: string }) => {
      conectarSesion(credenciales)
      return { ok: true }
    },
  )

  ipcMain.handle('sesion:estado', () => sesion)
  ipcMain.handle('helper:estado', () => ({ disponible: process.platform === 'win32' }))
  ipcMain.handle('monitor:clasificar', (_evento, accion) => clasificar(accion))
  // El cliente VNC del renderer se conecta por aca: websockify translate el
  // protocolo RFB del contenedor.
  ipcMain.handle('contenedor:display', () => `ws://127.0.0.1:${configuracion.puertoNovnc}/`)

  // El helper vigila el teclado (servicio de Windows) y las politicas de la
  // sesion del alumno: sin el, el Administrador de tareas y el menu Ejecutar
  // quedan disponibles.
  helper.conectar()
  if (process.platform === 'win32') {
    const aplicadas = await aplicarPoliticas()
    console.log(`[chamber] politicas de Windows aplicadas: ${aplicadas}`)
  }

  await crearVentana()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void crearVentana()
    }
  })
})

app.on('window-all-closed', () => {
  void detenerContenedor()
  cliente?.cerrar()
  puente.cerrar()
  helper.cerrar()
  if (process.platform === 'win32') {
    void quitarPoliticas()
  }
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
