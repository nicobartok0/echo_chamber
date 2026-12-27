import { execFile } from 'node:child_process'

/**
 * Politicas de Windows de la sesion del alumno.
 *
 * Son de HKCU: las aplica la propia app cuando arranca, asi que no hacen
 * falta privilegios de administrador y se pueden deshacer al salir.
 *
 * Las de la maquina (DisableCAD) las aplica el instalador del helper.
 */

export interface PoliticaWindows {
  ruta: string
  nombre: string
  valor: number | string
  tipo: 'REG_DWORD' | 'REG_SZ'
}

export const POLITICAS: PoliticaWindows[] = [
  // Administrador de tareas: no se puede abrir con ctrl+shift+esc.
  {
    ruta: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\System',
    nombre: 'DisableTaskMgr',
    valor: 1,
    tipo: 'REG_DWORD',
  },
  // Cerrar la ventana con alt+F4.
  {
    ruta: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\Explorer',
    nombre: 'NoClose',
    valor: 1,
    tipo: 'REG_DWORD',
  },
  // El menu Ejecutar (win + r).
  {
    ruta: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\Explorer',
    nombre: 'NoRun',
    valor: 1,
    tipo: 'REG_DWORD',
  },
  // El registro de Windows.
  {
    ruta: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\System',
    nombre: 'DisableRegistryTools',
    valor: 1,
    tipo: 'REG_DWORD',
  },
]

/**
 * Aplica una politica con reg.exe (no hace falta ningun modulo nativo).
 */
export function aplicarPolitica(politica: PoliticaWindows): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(
      'reg.exe',
      [
        'add',
        politica.ruta,
        '/v',
        politica.nombre,
        '/t',
        politica.tipo,
        '/d',
        String(politica.valor),
        '/f',
      ],
      { windowsHide: true },
      (error) => resolve(!error),
    )
  })
}

/** Quita una politica (para dejar la maquina como estaba). */
export function quitarPolitica(politica: PoliticaWindows): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(
      'reg.exe',
      ['delete', politica.ruta, '/v', politica.nombre, '/f'],
      { windowsHide: true },
      (error) => resolve(!error),
    )
  })
}

export async function aplicarTodas(): Promise<number> {
  let aplicadas = 0
  for (const politica of POLITICAS) {
    if (await aplicarPolitica(politica)) aplicadas += 1
  }
  return aplicadas
}

export async function quitarTodas(): Promise<void> {
  for (const politica of POLITICAS) {
    await quitarPolitica(politica)
  }
}
