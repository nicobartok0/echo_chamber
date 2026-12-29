import { contextBridge, ipcRenderer } from 'electron'

export interface Credenciales {
  key: string
  mail: string
  contrasena: string
}

/**
 * Superficie de IPC del Echo Chamber.
 * El renderer no tiene acceso a Node: solo a lo que se expone aca.
 */
const api = {
  entrar: (credenciales: Credenciales): Promise<{ ok: true }> =>
    ipcRenderer.invoke('sesion:entrar', credenciales),
  estadoSesion: () => ipcRenderer.invoke('sesion:estado'),
  diagnostico: () => ipcRenderer.invoke('entorno:diagnostico'),
  estadoHelper: () => ipcRenderer.invoke('helper:estado'),
  onEstadoConexion: (callback: (estado: string) => void): void => {
    ipcRenderer.on('sesion:estado', (_evento, estado: string) => callback(estado))
  },
  onMensaje: (callback: (mensaje: unknown) => void): void => {
    ipcRenderer.on('sesion:mensaje', (_evento, mensaje: unknown) => callback(mensaje))
  },
  urlDelDisplay: (): Promise<string> => ipcRenderer.invoke('contenedor:display'),
  onSesionLista: (callback: (lista: boolean) => void): void => {
    ipcRenderer.on('sesion:lista', (_evento, lista: boolean) => callback(lista))
  },
  onAviso: (
    callback: (aviso: { titulo: string; detalle: string; nivel: string }) => void,
  ): void => {
    ipcRenderer.on('chamber:aviso', (_evento, aviso) => callback(aviso))
  },
  onError: (callback: (error: { codigo: string; mensaje: string }) => void): void => {
    ipcRenderer.on('sesion:error', (_evento, error: { codigo: string; mensaje: string }) =>
      callback(error),
    )
  },
}

export type EchoChamberApi = typeof api

contextBridge.exposeInMainWorld('echo', api)
