#!/usr/bin/env node
/**
 * Genera los tipos TypeScript del contrato a partir de shared/esquemas/mensaje.schema.json.
 *
 *   node shared/scripts/generar-tipos.mjs            -> escribe src/contrato/tipos.ts
 *   node shared/scripts/generar-tipos.mjs --check    -> falla si el archivo generado está desactualizado
 *
 * El esquema JSON es la única fuente de verdad: los tipos se generan, no se escriben a mano.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = dirname(fileURLToPath(import.meta.url))
const raiz = resolve(aqui, '..', '..')
const esquemaPath = resolve(raiz, 'shared/esquemas/mensaje.schema.json')
const salidaPath = resolve(raiz, 'src/contrato/tipos.ts')

const esquema = JSON.parse(readFileSync(esquemaPath, 'utf-8'))

/** Convierte una propiedad del esquema JSON en su tipo TypeScript. */
function tsDe(prop) {
  if (prop.enum) {
    return prop.enum.map((v) => JSON.stringify(v)).join(' | ')
  }
  if (prop.type === 'array') {
    return `${tsDe(prop.items)}[]`
  }
  if (prop.type === 'object' && prop.properties) {
    // Objeto con forma definida: se genera en linea.
    const campos = Object.entries(prop.properties).map(([nombre, definicion]) => {
      const opcional = (prop.required ?? []).includes(nombre) ? '' : '?'
      return `${nombre}${opcional}: ${tsDe(definicion)}`
    })
    return `{ ${campos.join('; ')} }`
  }
  if (Array.isArray(prop.type)) {
    return prop.type.map((t) => tsDe({ type: t })).join(' | ')
  }
  switch (prop.type) {
    case 'string':
      return 'string'
    case 'number':
    case 'integer':
      return 'number'
    case 'boolean':
      return 'boolean'
    case 'object':
      return 'Record<string, unknown>'
    case 'null':
      return 'null'
    default:
      return 'unknown'
  }
}

function nombreDeTipo(tipo) {
  return tipo.charAt(0).toUpperCase() + tipo.slice(1)
}

const base = esquema.properties
const ramas = esquema.allOf ?? []

const tiposPayload = []
const uniones = []
const tiposVistos = []

for (const rama of ramas) {
  const tipo = rama.if?.properties?.tipo?.const
  if (!tipo) continue
  const payload = rama.then?.properties?.payload
  const props = payload?.properties ?? {}
  const requeridos = new Set(payload?.required ?? [])
  const campos = Object.entries(props).map(([campo, def]) => {
    const opcional = requeridos.has(campo) ? '' : '?'
    return `  ${campo}${opcional}: ${tsDe(def)}`
  })
  tiposPayload.push(`export interface Payload${nombreDeTipo(tipo)} {\n${campos.join('\n')}\n}`)
  uniones.push(
    `export interface Mensaje${nombreDeTipo(tipo)} extends MensajeBase {\n` +
      `  tipo: '${tipo}'\n` +
      `  payload: Payload${nombreDeTipo(tipo)}\n}`,
  )
  tiposVistos.push(tipo)
}

// Los tipos sin rama propia en el esquema (sin payload tipado) se agregan como
// mensaje de payload generico, para que la union cubra todo el enum.
for (const tipo of base.tipo.enum) {
  if (tiposVistos.includes(tipo)) continue
  tiposVistos.push(tipo)
  uniones.push(
    `export interface Mensaje${nombreDeTipo(tipo)} extends MensajeBase {\n` +
      `  tipo: '${tipo}'\n` +
      `  payload: Record<string, unknown>\n}`,
  )
}

const alias = [
  { nombre: 'CodigoError', origen: 'PayloadError', campo: 'codigo' },
  { nombre: 'CodigoEvento', origen: 'PayloadEvento', campo: 'evento' },
  { nombre: 'CodigoHito', origen: 'PayloadHito', campo: 'hito' },
  { nombre: 'EstadoSesionMensaje', origen: 'PayloadEstado', campo: 'estado' },
]
  .filter((a) => tiposPayload.some((p) => p.startsWith(`export interface ${a.origen} `)))
  .map((a) => `export type ${a.nombre} = ${a.origen}['${a.campo}']`)

const generado = `/**
 * Tipos del contrato Echo Chamber / Echo Server.
 *
 * ARCHIVO GENERADO: no editar a mano.
 * Fuente: shared/esquemas/mensaje.schema.json
 * Regenerar: npm run contrato:generar
 */

export type TipoMensaje =
${base.tipo.enum.map((t) => `  | '${t}'`).join('\n')}

export type Severidad = 'sospechoso' | 'critico'

export type EstadoSesion = 'abierta' | 'interrumpida' | 'expirada' | 'firmada' | 'cerrada'

${alias.join('\n\n')}

export interface MensajeBase {
  tipo: TipoMensaje
  sesion_id: string | null
  mail: string
  /** ISO 8601 en UTC. */
  timestamp: string
}

${tiposPayload.join('\n\n')}

${uniones.join('\n\n')}

export type Mensaje =
${tiposVistos.map((t) => `  | Mensaje${nombreDeTipo(t)}`).join('\n')}

export function esTipo<K extends TipoMensaje>(
  mensaje: Mensaje,
  tipo: K,
): mensaje is Extract<Mensaje, { tipo: K }> {
  return mensaje.tipo === tipo
}
`

if (process.argv.includes('--check')) {
  if (!existsSync(salidaPath)) {
    console.error(`Falta ${salidaPath}. Ejecutá: npm run contrato:generar`)
    process.exit(1)
  }
  const actual = readFileSync(salidaPath, 'utf-8')
  if (actual !== generado) {
    console.error(
      'src/contrato/tipos.ts está desactualizado respecto del esquema. Ejecutá: npm run contrato:generar',
    )
    process.exit(1)
  }
  console.log('Tipos del contrato al día.')
  process.exit(0)
}

mkdirSync(dirname(salidaPath), { recursive: true })
writeFileSync(salidaPath, generado, 'utf-8')
console.log(`Tipos generados en ${salidaPath}`)
