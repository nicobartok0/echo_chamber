#!/usr/bin/env node
/**
 * Electron 45 ya no descarga el binario en su postinstall: lo baja al primer uso.
 * electron-vite busca el binario antes de arrancar, asi que sin esto
 * `npm run dev` falla con "Error: Electron uninstall".
 *
 * Este script se corre en el postinstall del proyecto y deja el binario listo.
 * Se puede saltear con ELECTRON_SKIP_BINARY_DOWNLOAD=1 (por ejemplo en la CI,
 * donde electron-builder baja su propia copia).
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const electronDir = join(raiz, 'node_modules', 'electron')

if (process.env.ELECTRON_SKIP_BINARY_DOWNLOAD === '1') {
  console.log('ELECTRON_SKIP_BINARY_DOWNLOAD=1: no se descarga el binario de Electron.')
  process.exit(0)
}

if (!existsSync(electronDir)) {
  console.log('Electron no esta en node_modules: nada que hacer.')
  process.exit(0)
}

const pathFile = join(electronDir, 'path.txt')
if (existsSync(pathFile)) {
  const relativo = readFileSync(pathFile, 'utf-8').trim()
  if (relativo !== '' && existsSync(join(electronDir, 'dist', relativo))) {
    console.log('El binario de Electron ya esta instalado.')
    process.exit(0)
  }
}

console.log('Descargando el binario de Electron...')
const instalador = join(electronDir, 'install.js')
const resultado = spawnSync(process.execPath, [instalador], {
  stdio: 'inherit',
  cwd: electronDir,
})

if (resultado.status !== 0) {
  console.error('No se pudo descargar el binario de Electron.')
  process.exit(resultado.status ?? 1)
}
