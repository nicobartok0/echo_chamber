import { spawn } from 'node:child_process'
import { sePermiteSinVerificar, verificarImagen } from './imagen'

/**
 * Gestión del contenedor de trabajo.
 *
 * El chamber no corre el contenedor: lo levanta con el CLI de Docker, lo
 * alimenta con el daemon monitor y lo destruye al terminar la sesión.
 *
 * Ver docs/architecture/002_aislamiento_chamber.md y
 * docs/architecture/009_distribucion_e_instalacion.md.
 */

/**
 * Puerto en el que escucha el daemon monitor DENTRO del contenedor.
 *
 * Es fijo a proposito: la allowlist de red deja salir las respuestas de este
 * puerto (ver contenedor/allowlist.sh), asi que el puerto interno y el que
 * permite el firewall tienen que ser siempre el mismo. El puerto del host es
 * libre.
 */
export const PUERTO_DAEMON_INTERNO = 9300

export interface ReglaAcceso {
  host: string
  prefijo_camino?: string
  prefijo_secreto?: string
  descripcion?: string
}

export interface OpcionesContenedor {
  /** Nombre de la imagen (por ejemplo `echo-chamber:latest`). */
  imagen: string
  /** Nombre del contenedor de esta sesión. */
  nombre: string
  /** Puerto del host donde está publicado el daemon monitor. */
  puertoPuente: number
  /** Puerto VNC del host. */
  puertoVnc?: number
  /** Puerto noVNC del host. */
  puertoNovnc?: number
  /** Puerto de code-server en el host. */
  puertoCodeServer?: number
  /**
   * Reglas de acceso a endpoints adicionales (SPEC 007 / docs/ruleset.md).
   * Se pasan al contenedor, que las aplica al proxy antes de arrancar.
   */
  endpointsPermitidos?: ReglaAcceso[]
}

export interface ResultadoComando {
  codigo: number
  salida: string
  error: string
}

export type Corredor = (comando: string, argumentos: string[]) => Promise<ResultadoComando>

export const corredorPorDefecto: Corredor = (comando, argumentos) =>
  new Promise((resolve) => {
    const proceso = spawn(comando, argumentos, { windowsHide: true })
    let salida = ''
    let error = ''
    proceso.stdout.on('data', (datos) => (salida += datos.toString()))
    proceso.stderr.on('data', (datos) => (error += datos.toString()))
    proceso.on('close', (codigo) => resolve({ codigo: codigo ?? 0, salida, error }))
    proceso.on('error', (fallo) => resolve({ codigo: -1, salida, error: fallo.message }))
  })

export class Contenedor {
  private arrancado = false

  constructor(
    private readonly opciones: OpcionesContenedor,
    private readonly correr: Corredor = corredorPorDefecto,
  ) {}

  get nombre(): string {
    return this.opciones.nombre
  }

  get vivo(): boolean {
    return this.arrancado
  }

  /** El puerto en el que escucha el daemon, adentro del contenedor. */
  get puertoInternoDelDaemon(): number {
    return PUERTO_DAEMON_INTERNO
  }

  async existe(): Promise<boolean> {
    const resultado = await this.correr('docker', ['image', 'inspect', this.opciones.imagen])
    return resultado.codigo === 0
  }

  /**
   * Verifica que la imagen sea la que se construyó desde el repositorio.
   *
   * Si no coincide, no se levanta el contenedor: una imagen alterada
   * rompería todas las garantías (daemon, proxy, evidencia).
   * Ver docs/specs/009_integridad_de_la_imagen.md.
   */
  async verificarIntegridad(): Promise<{ ok: boolean; mensaje: string }> {
    const verificacion = await verificarImagen(this.opciones.imagen)

    if (verificacion.coincide) {
      return { ok: true, mensaje: `Imagen verificada: ${verificacion.digestLocal}` }
    }

    if (verificacion.alterada) {
      if (sePermiteSinVerificar()) {
        const mensaje =
          `ATENCION: la imagen no es la del repositorio y se permite correrla igual ` +
          `(${process.env['ECHO_PERMITIR_IMAGEN_NO_VERIFICADA']}=1).\n${verificacion.motivo ?? ''}`
        console.error(`[chamber] ${mensaje}`)
        return { ok: true, mensaje }
      }
      return {
        ok: false,
        mensaje:
          `La imagen ${this.opciones.imagen} no coincide con la del repositorio.\n` +
          `${verificacion.motivo ?? ''}\n` +
          'No se levanta el contenedor. Si es la imagen correcta, actualizá el digest ' +
          'esperado (contenedor/publicar-imagen.sh) o cargá la imagen buena.',
      }
    }

    // No se pudo verificar (no hay imagen, o no hay digest esperado).
    console.warn(`[chamber] ${verificacion.motivo ?? 'No se pudo verificar la imagen.'}`)
    return { ok: true, mensaje: verificacion.motivo ?? 'No se pudo verificar la imagen.' }
  }

  /**
   * Levanta el contenedor.
   *
   * Los puertos se publican **sólo en 127.0.0.1**: en la red del laboratorio
   * el contenedor no es alcanzable desde otra máquina.
   */
  async iniciar(): Promise<ResultadoComando> {
    const { imagen, nombre, puertoPuente } = this.opciones
    const argumentos = [
      'run',
      '-d',
      '--name',
      nombre,
      // Para las reglas de iptables de la allowlist de red.
      '--cap-add=NET_ADMIN',
      // Para el sandbox de namespaces de Chrome.
      '--security-opt',
      'seccomp=unconfined',
      // El daemon escucha adentro y la app se conecta desde el host.
      '-p',
      `127.0.0.1:${puertoPuente}:${this.puertoInternoDelDaemon}`,
    ]

    if (this.opciones.puertoVnc) {
      argumentos.push('-p', `127.0.0.1:${this.opciones.puertoVnc}:5901`)
    }
    if (this.opciones.puertoNovnc) {
      argumentos.push('-p', `127.0.0.1:${this.opciones.puertoNovnc}:6080`)
    }
    if (this.opciones.puertoCodeServer) {
      argumentos.push('-p', `127.0.0.1:${this.opciones.puertoCodeServer}:8080`)
    }

    if (this.opciones.endpointsPermitidos?.length) {
      argumentos.push(
        '-e',
        `ECHO_ENDPOINTS_PERMITIDOS=${JSON.stringify(this.opciones.endpointsPermitidos)}`,
      )
    }

    argumentos.push(imagen)

    const resultado = await this.correr('docker', argumentos)
    this.arrancado = resultado.codigo === 0
    return resultado
  }

  /**
   * Arranca el daemon monitor dentro del contenedor.
   *
   * El daemon corre como root y habla con la app por el puerto del puente.
   */
  async iniciarDaemon(sesionId: string, mail: string, token: string): Promise<ResultadoComando> {
    const argumentos = [
      'exec',
      '-d',
      '-e',
      'DISPLAY=:1',
      '-e',
      `ECHO_PUERTE=${this.puertoInternoDelDaemon}`,
      '-e',
      `ECHO_TOKEN=${token}`,
      '-e',
      `ECHO_SESION_ID=${sesionId}`,
      '-e',
      `ECHO_MAIL=${mail}`,
      this.opciones.nombre,
      'bash',
      '-c',
      // El log del daemon queda en el contenedor: sirve para depurar.
      'python3 -u /opt/echo-daemon/monitor.py > /tmp/daemon.log 2>&1',
    ]
    return this.correr('docker', argumentos)
  }

  async detener(): Promise<ResultadoComando> {
    const resultado = await this.correr('docker', ['rm', '-f', this.opciones.nombre])
    this.arrancado = false
    return resultado
  }

  async estado(): Promise<{ vivo: boolean; salida: string }> {
    const resultado = await this.correr('docker', [
      'ps',
      '--filter',
      `name=${this.opciones.nombre}`,
      '--format',
      '{{.Names}} {{.Status}}',
    ])
    return { vivo: resultado.salida.trim().length > 0, salida: resultado.salida.trim() }
  }
}
