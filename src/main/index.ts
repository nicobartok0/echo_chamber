import { app, BrowserWindow, ipcMain } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { cargarConfiguracion, type Configuracion } from '../config'
import { ClienteDelHelper } from '../helper/cliente'
import { clasificar } from '../monitor/clasificador'
import { ClienteDeSesion } from '../session/cliente'
import { reducir, SESION_INICIAL, type Sesion } from '../session/estado'

let ventana: BrowserWindow | null = null
let cliente: ClienteDeSesion | null = null
let sesion: Sesion = SESION_INICIAL
const helper = new ClienteDelHelper()

function rutaPreload(): string {
  const mjs = join(__dirname, '../preload/index.mjs')
  return existsSync(mjs) ? mjs : join(__dirname, '../preload/index.js')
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

function conectar(
  configuracion: Configuracion,
  credenciales: { key: string; mail: string; contrasena: string },
): void {
  cliente = new ClienteDeSesion({
    url: configuracion.urlServidor,
    credenciales,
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
          reconexion: false,
        })
      }
      if (mensaje.tipo === 'error') {
        sesion = reducir(sesion, { tipo: 'login-rechazado', codigo: mensaje.payload.codigo })
      }
      ventana?.webContents.send('sesion:mensaje', mensaje)
    },
  })
  cliente.conectar()
}

app.whenReady().then(async () => {
  const configuracion = cargarConfiguracion()

  ipcMain.handle(
    'sesion:entrar',
    (_evento, credenciales: { key: string; mail: string; contrasena: string }) => {
      conectar(configuracion, credenciales)
      return { ok: true }
    },
  )

  ipcMain.handle('sesion:estado', () => sesion)
  ipcMain.handle('helper:estado', () => helper.estado())
  ipcMain.handle('monitor:clasificar', (_evento, accion) => clasificar(accion))

  await crearVentana()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void crearVentana()
    }
  })
})

app.on('window-all-closed', () => {
  cliente?.cerrar()
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
