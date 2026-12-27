import './style.css'

interface Credenciales {
  key: string
  mail: string
  contrasena: string
}

interface EchoApi {
  entrar: (credenciales: Credenciales) => Promise<{ ok: true }>
  estadoSesion: () => Promise<unknown>
  estadoHelper: () => Promise<string>
  onEstadoConexion: (callback: (estado: string) => void) => void
  onMensaje: (callback: (mensaje: unknown) => void) => void
  onError: (callback: (error: { codigo: string; mensaje: string }) => void) => void
}

declare global {
  interface Window {
    echo: EchoApi
  }
}

const aviso = document.getElementById('aviso')
const login = document.getElementById('login')
const acepto = document.getElementById('acepto') as HTMLInputElement | null
const continuar = document.getElementById('continuar') as HTMLButtonElement | null
const formulario = document.getElementById('formulario') as HTMLFormElement | null
const error = document.getElementById('error')
const conexion = document.getElementById('conexion')

function mostrar(elemento: HTMLElement | null): void {
  if (elemento) elemento.classList.remove('oculto')
}

function ocultar(elemento: HTMLElement | null): void {
  if (elemento) elemento.classList.add('oculto')
}

acepto?.addEventListener('change', () => {
  if (continuar) continuar.disabled = !(acepto.checked && acepto.checked)
})

continuar?.addEventListener('click', () => {
  ocultar(aviso)
  mostrar(login)
})

formulario?.addEventListener('submit', (evento) => {
  evento.preventDefault()
  const mail = (document.getElementById('mail') as HTMLInputElement).value
  const contrasena = (document.getElementById('contrasena') as HTMLInputElement).value
  const key = (document.getElementById('key') as HTMLInputElement).value

  void window.echo.entrar({ mail, contrasena, key }).catch((fallo: unknown) => {
    if (error) {
      error.textContent = `No se pudo iniciar la sesion: ${String(fallo)}`
      mostrar(error)
    }
  })
})

window.echo.onEstadoConexion((estado) => {
  if (conexion) {
    conexion.textContent = `Conexion con el servidor: ${estado}`
  }
})

window.echo.onError(({ mensaje }) => {
  if (error) {
    error.textContent = mensaje
    error.classList.remove('oculto')
  }
})
