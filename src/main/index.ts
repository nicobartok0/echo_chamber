import { app, BrowserWindow, ipcMain } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { cargarConfiguracion, type Configuracion } from '../config'
import { revisarEntorno } from '../diagnostico'
import { Contenedor, type ReglaAcceso } from '../contenedor'
import { PuenteDelDaemon, tokenAleatorio } from '../daemon'
import { ClienteDelHelper } from '../helper/cliente'
import {
  aplicarTodas as aplicarPoliticas,
  quitarTodas as quitarPoliticas,
} from '../helper/politicas'
import { clasificar } from '../monitor/clasificador'
import type { Mensaje } from '../contrato/tipos'
import { ClienteDeSesion } from '../session/cliente'
import { evaluarFirma, mensajeDeFirma, type EstadoDeFirma } from '../session/firma'
import { cargarSesion, guardarSesion } from '../session/persistencia'
import { reducir, SESION_INICIAL, type Sesion } from '../session/estado'

let ventana: BrowserWindow | null = null
let cliente: ClienteDeSesion | null = null
let sesion: Sesion = SESION_INICIAL
/** Estado de la entrega: lo que hace falta para decidir si se firma. */
const estadoDeFirma: EstadoDeFirma = {
  firmado: false,
  intentosDeSalida: 0,
  ultimoHito: null,
}
let contenedor: Contenedor | null = null
const helper = new ClienteDelHelper({
  alAviso: (aviso) => {
    // El helper avisa de los intentos de salirse del chamber: invalidan la entrega.
    estadoDeFirma.intentosDeSalida += 1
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
  // En desarrollo, electron-vite sirve el renderer desde el servidor de Vite
  // (ELECTRON_RENDERER_URL). En produccion, desde el archivo compilado.
  // Sin esto, en `npm run dev` se carga el renderer viejo que quedo en out/.
  if (process.env['ELECTRON_RENDERER_URL']) {
    await ventana.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    await ventana.loadFile(join(__dirname, '../renderer/index.html'))
  }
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

  // La imagen tiene que ser la que se construyó desde el repositorio.
  const integridad = await contenedor.verificarIntegridad()
  if (!integridad.ok) {
    console.error('[chamber]', integridad.mensaje)
    ventana?.webContents.send('chamber:aviso', {
      titulo: 'No se puede levantar el entorno',
      detalle: integridad.mensaje,
      nivel: 'error',
    })
    contenedor = null
    return
  }
  console.log('[chamber]', integridad.mensaje)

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

  // El contenedor tarda en levantarse (display, code-server, proxy). El alumno
  // no debe ver una pantalla en blanco: se espera a que este listo.
  const listo = await esperarElContenedor()
  if (!listo) {
    console.error('[chamber] el contenedor no quedo listo a tiempo')
  }

  ventana?.webContents.send('contenedor:estado', { vivo: listo })
  if (listo) {
    ventana?.webContents.send('sesion:lista', true)
  }
}

/**
 * Espera a que el contenedor este listo: code-server respondiendo y el display
 * escuchando. Devuelve false si se agota el tiempo.
 */
async function esperarElContenedor(timeout = 60_000): Promise<boolean> {
  const limite = Date.now() + timeout
  const url = `http://127.0.0.1:${configuracion.puertoCodeServer}/healthz`
  while (Date.now() < limite) {
    try {
      const respuesta = await fetch(url, { signal: AbortSignal.timeout(2000) })
      if (respuesta.ok) {
        console.log('[chamber] el contenedor esta listo')
        return true
      }
    } catch {
      // Todavia no esta.
    }
    await new Promise((hecho) => setTimeout(hecho, 1000))
  }
  return false
}

/** Manda al server un mensaje que vino del daemon. */
function reenviarAlServer(mensaje: Mensaje): void {
  if (!cliente) return
  cliente.enviar(mensaje)
}

/** Manda un mensaje al daemon del contenedor. */
function enviarAlDaemon(mensaje: Mensaje): void {
  puente?.enviar(mensaje)
}

/**
 * Un mensaje del daemon: actualiza el estado local y lo reenvia al server.
 */
function mensajeDelDaemon(mensaje: Mensaje): void {
  if (mensaje.tipo === 'hito') {
    estadoDeFirma.ultimoHito = mensaje.payload.hito
    // El push exitoso es lo que habilita la firma.
    if (mensaje.payload.hito === 'repositorio_pusheado' && sesion.sesion_id) {
      sesion = reducir(sesion, {
        tipo: 'push-exitoso',
        repositorio: mensaje.payload.nombre,
      })
    }
  }
  reenviarAlServer(mensaje)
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
      if (mensaje.tipo === 'hito') {
        estadoDeFirma.ultimoHito = mensaje.payload.hito
      }
      if (mensaje.tipo === 'peticion_firma') {
        responderLaFirma(mensaje.payload.id, mensaje.payload.repositorio)
      }
      ventana?.webContents.send('sesion:mensaje', mensaje)
    },
  })
  cliente.conectar()
}

/**
 * El alumno ejecuto `sign <repositorio>`: el daemon nos pasa la peticion y
 * nosotros decidimos si la entrega es valida.
 */
function responderLaFirma(id: string, repositorio: string): void {
  const resultado = evaluarFirma(sesion, repositorio, estadoDeFirma)
  estadoDeFirma.firmado = true

  // 1. La respuesta al daemon, que la muestra en la terminal del alumno.
  const respuesta: Mensaje = {
    tipo: 'respuesta_firma',
    sesion_id: sesion.sesion_id,
    mail: sesion.mail ?? '',
    timestamp: new Date().toISOString(),
    payload: {
      id,
      repositorio,
      validado: resultado.validado,
      motivo: resultado.motivo,
    },
  }
  enviarAlDaemon(respuesta)

  // 2. La firma para el Echo Server.
  cliente?.enviar(mensajeDeFirma(sesion, repositorio, resultado))

  ventana?.webContents.send('chamber:aviso', {
    titulo: resultado.validado ? 'Entrega firmada' : 'No se pudo firmar',
    detalle: resultado.validado
      ? `La entrega de ${repositorio} quedo registrada.`
      : (resultado.motivo ?? 'La entrega no es valida.'),
    nivel: resultado.validado ? 'ok' : 'error',
  })

  if (resultado.validado) {
    sesion = reducir(sesion, { tipo: 'firma-enviada', repositorio, validado: true })
    void detenerContenedor()
  }
}

app.whenReady().then(async () => {
  configuracion = cargarConfiguracion(app.getPath('userData'))

  // El puente con el daemon monitor: la app se conecta al puerto publicado
  // del contenedor. Reintenta solo, porque el daemon arranca después.
  puente = new PuenteDelDaemon({
    puerto: configuracion.puertoPuente,
    token: tokenDelPuente,
    alMensaje: (mensaje) => mensajeDelDaemon(mensaje),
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
  ipcMain.handle('entorno:diagnostico', () => revisarEntorno(configuracion.imagenContenedor))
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
