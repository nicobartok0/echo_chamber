import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import esquemaCrudo from '../shared/esquemas/mensaje.schema.json'

interface Esquema {
  properties: { tipo: { enum: string[] } }
  allOf: {
    then?: { properties?: { payload?: { properties?: Record<string, { enum?: string[] }> } } }
  }[]
}

const esquema = esquemaCrudo as unknown as Esquema

/**
 * El esquema JSON es la fuente de verdad, pero /shared/eventos.md es lo que
 * lee la gente. Este test verifica que los dos no se contradigan.
 */
const md = readFileSync(new URL('../shared/eventos.md', import.meta.url), 'utf-8')

function idsDeSeccion(titulo: string): string[] {
  const inicio = md.indexOf(`## ${titulo}`)
  if (inicio === -1) throw new Error(`No se encontro la seccion "${titulo}" en eventos.md`)
  const resto = md.slice(inicio)
  const fin = resto.indexOf('\n## ', 1)
  const seccion = fin === -1 ? resto : resto.slice(0, fin)
  return [...seccion.matchAll(/^\|\s*`([a-z_]+)`\s*\|/gm)].map((m) => m[1] as string)
}

function enumDePayload(campo: string): string[] {
  const rama = esquema.allOf.find(
    (r) => r.then?.properties?.payload?.properties?.[campo]?.enum !== undefined,
  )
  const valores = rama?.then?.properties?.payload?.properties?.[campo]?.enum ?? []
  return valores
}

describe('eventos.md y el esquema no se contradicen', () => {
  it('los hitos del documento son los del esquema', () => {
    expect(idsDeSeccion('3. Catálogo de hitos').sort()).toEqual(enumDePayload('hito').sort())
  })

  it('los eventos del documento son los del esquema', () => {
    expect(idsDeSeccion('4. Catálogo de eventos sospechosos').sort()).toEqual(
      enumDePayload('evento').sort(),
    )
  })

  it('los estados de sesion del documento son los del esquema', () => {
    expect(idsDeSeccion('5. Estados de sesión').sort()).toEqual(enumDePayload('estado').sort())
  })

  it('los codigos de error del documento son los del esquema', () => {
    const inicio = md.indexOf('### 2.1. Códigos de error')
    const seccion = md.slice(inicio, md.indexOf('\n## ', inicio))
    const codigos = [...seccion.matchAll(/^\|\s*`([a-z_]+)`\s*\|/gm)].map((m) => m[1] as string)
    expect(codigos.sort()).toEqual(enumDePayload('codigo').sort())
  })

  it('los tipos de mensaje del documento son los del esquema', () => {
    const inicio = md.indexOf('## 2. Tipos de mensaje')
    const seccion = md.slice(inicio, md.indexOf('### 2.1', inicio))
    const tipos = [...seccion.matchAll(/^\|\s*`([a-z_]+)`\s*\|/gm)].map((m) => m[1] as string)
    expect(tipos.sort()).toEqual([...esquema.properties.tipo.enum].sort())
  })
})
