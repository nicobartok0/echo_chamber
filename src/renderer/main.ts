import './style.css'
import RFB from '@novnc/novnc'

/**
 * La kiosk del chamber.
 *
 * Lo que el alumno ve es el display del contenedor, al que nos conectamos por
 * VNC. El teclado y el mouse viajan al contenedor, asi que el keylogger (que
 * esta ahi adentro) los ve: por eso todo lo que el alumno escribe queda
 * registrado, y por eso lo que escribe en GitHub se puede excluir.
 *
 * Ver docs/architecture/012_display_del_contenedor.md.
 */

interface EchoApi {
  entrar: (credenciales: { key: string; mail: string; contrasena: string }) => Promise<{ ok: true }>
  estadoSesion: () => Promise<unknown>
  estadoHelper: () => Promise<string>
  urlDelDisplay: () => Promise<string>
  onEstadoConexion: (callback: (estado: string) => void) => void
  onMensaje: (callback: (mensaje: unknown) => void) => void
  onError: (callback: (error: { codigo: string; mensaje: string }) => void) => void
  onSesionLista: (callback: (lista: boolean) => void) => void
  onAviso: (callback: (aviso: { titulo: string; detalle: string; nivel: string }) => void) => void
}

declare global {
  interface Window {
    echo: EchoApi
  }
}

const pantalla = document.getElementById('pantalla') as HTMLDivElement
const aviso = document.getElementById('aviso') as HTMLElement
const login = document.getElementById('login') as HTMLElement
const formulario = document.getElementById('formulario') as HTMLFormElement
const acepto = document.getElementById('acepto') as HTMLInputElement
const continuar = document.getElementById('continuar') as HTMLButtonElement
const error = document.getElementById('error')
const estado = document.getElementById('estado')
const contenedorAvisos = document.getElementById('avisos') as HTMLDivElement

let rfb: RFB | null = null

function mostrar(elemento: HTMLElement): void {
  elemento.classList.remove('oculto')
}

function ocultar(elemento: HTMLElement): void {
  elemento.classList.add('oculto')
}

/** Conecta el cliente VNC al display del contenedor. */
async function conectarAlDisplay(): Promise<void> {
  if (rfb) return
  const url = await window.echo.urlDelDisplay()
  rfb = new RFB(pantalla, url, { shared: true })
  rfb.scaleViewport = true
  rfb.resizeSession = false
  rfb.focusOnClick = true
  rfb.addEventListener('connect', () => {
    if (estado) estado.textContent = 'Sesión iniciada.'
  })
  rfb.addEventListener('disconnect', () => {
    if (estado) estado.textContent = 'Se cortó la conexión con el entorno.'
  })
}

/** Muestra un aviso del chamber por encima de la pantalla. */
function mostrarAviso(aviso: { titulo: string; detalle: string; nivel: string }): void {
  const caja = document.createElement('div')
  caja.className = `aviso-flotante aviso-${aviso.nivel}`
  caja.innerHTML = `<strong>${aviso.titulo}</strong><p>${aviso.detalle}</p>`
  contenedorAvisos.appendChild(caja)
  setTimeout(() => caja.remove(), 6000)
}

acepto.addEventListener('change', () => {
  continuar.disabled = !acepto.checked
})

continuar.addEventListener('click', () => {
  ocultar(aviso)
  mostrar(login)
})

formulario.addEventListener('submit', (evento) => {
  evento.preventDefault()
  const mail = (document.getElementById('mail') as HTMLInputElement).value
  const contrasena = (document.getElementById('contrasena') as HTMLInputElement).value
  const key = (document.getElementById('key') as HTMLInputElement).value

  void window.echo.entrar({ mail, contrasena, key }).catch((fallo: unknown) => {
    if (error) {
      error.textContent = `No se pudo iniciar la sesión: ${String(fallo)}`
      mostrar(error)
    }
  })
})

window.echo.onEstadoConexion((estadoConexion) => {
  if (estado) estado.textContent = `Conexión con el servidor: ${estadoConexion}`
})

window.echo.onError(({ mensaje }) => {
  if (error) {
    error.textContent = mensaje
    mostrar(error)
  }
})

// Cuando el server acepta la sesion, el contenedor ya esta levantando:
// se oculta el login y se muestra el display.
window.echo.onSesionLista((lista) => {
  if (!lista) return
  ocultar(login)
  void conectarAlDisplay()
})

window.echo.onAviso((avisoNuevo) => mostrarAviso(avisoNuevo))
