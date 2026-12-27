/**
 * Tipos del contrato Echo Chamber / Echo Server.
 *
 * ARCHIVO GENERADO: no editar a mano.
 * Fuente: shared/esquemas/mensaje.schema.json
 * Regenerar: npm run contrato:generar
 */

export type TipoMensaje =
  | 'autenticar'
  | 'autenticado'
  | 'error'
  | 'hito'
  | 'evento'
  | 'keystrokes'
  | 'clipboard'
  | 'archivo'
  | 'comando'
  | 'estado'
  | 'consentimiento'
  | 'firma'
  | 'pantalla'
  | 'streaming'
  | 'reglaset'
  | 'peticion_firma'
  | 'respuesta_firma'

export type Severidad = 'sospechoso' | 'critico'

export type EstadoSesion = 'abierta' | 'interrumpida' | 'expirada' | 'firmada' | 'cerrada'

export type CodigoError = PayloadError['codigo']

export type CodigoEvento = PayloadEvento['evento']

export type CodigoHito = PayloadHito['hito']

export type EstadoSesionMensaje = PayloadEstado['estado']

export interface MensajeBase {
  tipo: TipoMensaje
  sesion_id: string | null
  mail: string
  /** ISO 8601 en UTC. */
  timestamp: string
}

export interface PayloadAutenticar {
  key: string
  mail: string
  contrasena: string
  sesion_id?: string | null
}

export interface PayloadAutenticado {
  sesion_id: string
  rol: "Alumno" | "Profesor"
  endpoints_permitidos: { host: string; prefijo_camino?: string; prefijo_secreto?: string; descripcion?: string }[]
}

export interface PayloadError {
  codigo: "credenciales_invalidas" | "key_invalida" | "auspicio_inactivo" | "sesion_expirada" | "mensaje_invalido" | "error_interno"
  mensaje: string
}

export interface PayloadHito {
  hito: "sesion_abierta" | "repositorio_clonado" | "repositorio_pusheado" | "sesion_firmada" | "sesion_cerrada"
  nombre: string
}

export interface PayloadEvento {
  evento: "intento_alt_tab" | "intento_alt_shift_tab" | "tecla_windows" | "aplicacion_bloqueada" | "salida_red_bloqueada" | "intento_cierre_app" | "intento_task_manager" | "intento_matar_monitor" | "reconexion_misma_sesion" | "firmar_sin_push"
  severidad: "sospechoso" | "critico"
  detalle: string
}

export interface PayloadKeystrokes {
  teclas: string
  timestamp_inicio?: string
}

export interface PayloadClipboard {
  contenido: string
}

export interface PayloadArchivo {
  ruta: string
  tipo: "archivo" | "carpeta"
}

export interface PayloadComando {
  comando: string
  resultado: "ok" | "error"
  codigo?: number | null
}

export interface PayloadEstado {
  estado: "abierta" | "interrumpida" | "expirada" | "firmada" | "cerrada"
}

export interface PayloadConsentimiento {
  timestamp: string
}

export interface PayloadFirma {
  validado: boolean
  repositorio: string
  motivo?: string | null
}

export interface PayloadPantalla {
  frame: string
  formato?: "jpeg" | "webp"
}

export interface PayloadStreaming {
  activo: boolean
}

export interface PayloadReglaset {
  endpoints_permitidos: { host: string; prefijo_camino?: string; prefijo_secreto?: string; descripcion?: string }[]
}

export interface PayloadPeticion_firma {
  id: string
  repositorio: string
}

export interface PayloadRespuesta_firma {
  id: string
  repositorio: string
  validado: boolean
  motivo?: string | null
}

export interface MensajeAutenticar extends MensajeBase {
  tipo: 'autenticar'
  payload: PayloadAutenticar
}

export interface MensajeAutenticado extends MensajeBase {
  tipo: 'autenticado'
  payload: PayloadAutenticado
}

export interface MensajeError extends MensajeBase {
  tipo: 'error'
  payload: PayloadError
}

export interface MensajeHito extends MensajeBase {
  tipo: 'hito'
  payload: PayloadHito
}

export interface MensajeEvento extends MensajeBase {
  tipo: 'evento'
  payload: PayloadEvento
}

export interface MensajeKeystrokes extends MensajeBase {
  tipo: 'keystrokes'
  payload: PayloadKeystrokes
}

export interface MensajeClipboard extends MensajeBase {
  tipo: 'clipboard'
  payload: PayloadClipboard
}

export interface MensajeArchivo extends MensajeBase {
  tipo: 'archivo'
  payload: PayloadArchivo
}

export interface MensajeComando extends MensajeBase {
  tipo: 'comando'
  payload: PayloadComando
}

export interface MensajeEstado extends MensajeBase {
  tipo: 'estado'
  payload: PayloadEstado
}

export interface MensajeConsentimiento extends MensajeBase {
  tipo: 'consentimiento'
  payload: PayloadConsentimiento
}

export interface MensajeFirma extends MensajeBase {
  tipo: 'firma'
  payload: PayloadFirma
}

export interface MensajePantalla extends MensajeBase {
  tipo: 'pantalla'
  payload: PayloadPantalla
}

export interface MensajeStreaming extends MensajeBase {
  tipo: 'streaming'
  payload: PayloadStreaming
}

export interface MensajeReglaset extends MensajeBase {
  tipo: 'reglaset'
  payload: PayloadReglaset
}

export interface MensajePeticion_firma extends MensajeBase {
  tipo: 'peticion_firma'
  payload: PayloadPeticion_firma
}

export interface MensajeRespuesta_firma extends MensajeBase {
  tipo: 'respuesta_firma'
  payload: PayloadRespuesta_firma
}

export type Mensaje =
  | MensajeAutenticar
  | MensajeAutenticado
  | MensajeError
  | MensajeHito
  | MensajeEvento
  | MensajeKeystrokes
  | MensajeClipboard
  | MensajeArchivo
  | MensajeComando
  | MensajeEstado
  | MensajeConsentimiento
  | MensajeFirma
  | MensajePantalla
  | MensajeStreaming
  | MensajeReglaset
  | MensajePeticion_firma
  | MensajeRespuesta_firma

export function esTipo<K extends TipoMensaje>(
  mensaje: Mensaje,
  tipo: K,
): mensaje is Extract<Mensaje, { tipo: K }> {
  return mensaje.tipo === tipo
}
