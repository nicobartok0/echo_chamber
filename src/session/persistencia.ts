import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

/**
 * La sesion viva del chamber, guardada en disco.
 *
 * Sirve para dos cosas:
 *  - reingresar a la misma sesion dentro de la ventana de gracia,
 *  - que el daemon monitor sepa con que sesionID etiqueta sus mensajes.
 */
export interface SesionGuardada {
  sesion_id: string
  mail: string
  key: string
  guardada_en: string
}

export function cargarSesion(ruta: string): SesionGuardada | null {
  if (!existsSync(ruta)) return null
  try {
    const crudo = JSON.parse(readFileSync(ruta, 'utf-8')) as Partial<SesionGuardada>
    if (!crudo.sesion_id || !crudo.mail) return null
    return {
      sesion_id: String(crudo.sesion_id),
      mail: String(crudo.mail),
      key: String(crudo.key ?? ''),
      guardada_en: String(crudo.guardada_en ?? ''),
    }
  } catch {
    return null
  }
}

export function guardarSesion(ruta: string, sesion: SesionGuardada): void {
  writeFileSync(ruta, JSON.stringify(sesion, null, 2), 'utf-8')
}

export function borrarSesion(ruta: string): void {
  rmSync(ruta, { force: true })
}
