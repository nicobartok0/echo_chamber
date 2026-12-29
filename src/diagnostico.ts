import { docker, laImagenEsta, digestDeLaImagen } from './imagen'
import { DIGEST_ESPERADO } from './imagen-esperada'

/**
 * El chequeo del entorno (`echo-chamber doctor`).
 *
 * Le dice al profesor si la maquina esta lista para rendir un examen, y
 * donde esta cada cosa. Ver docs/specs/009_integridad_de_la_imagen.md.
 */

export interface Chequeo {
  nombre: string
  ok: boolean
  detalle: string
}

export interface Diagnostico {
  chequeos: Chequeo[]
  todoOk: boolean
}

export async function revisarEntorno(imagenContenedor: string): Promise<Diagnostico> {
  const chequeos: Chequeo[] = []

  // --- docker ---
  const version = await docker(['version', '--format', '{{.Server.Version}}'])
  chequeos.push({
    nombre: 'Docker',
    ok: version !== null,
    detalle: version ? `Docker ${version}` : 'No se pudo hablar con Docker.',
  })

  // --- la imagen ---
  const hayImagen = await laImagenEsta(imagenContenedor)
  const digestLocal = hayImagen ? await digestDeLaImagen(imagenContenedor) : null
  if (!hayImagen) {
    chequeos.push({
      nombre: 'Imagen del contenedor',
      ok: false,
      detalle: `La imagen ${imagenContenedor} no esta en esta maquina. Bajala del registry o cargala con docker load.`,
    })
  } else if (!DIGEST_ESPERADO) {
    chequeos.push({
      nombre: 'Imagen del contenedor',
      ok: true,
      detalle: `${imagenContenedor} (${digestLocal}) - todavia no hay digest esperado registrado.`,
    })
  } else {
    const coincide = digestLocal === DIGEST_ESPERADO
    chequeos.push({
      nombre: 'Imagen del contenedor',
      ok: coincide,
      detalle: coincide
        ? `${imagenContenedor} coincide con la del repositorio.`
        : `La imagen NO coincide con la del repositorio.\n  local:    ${digestLocal}\n  esperada: ${DIGEST_ESPERADO}`,
    })
  }

  // --- el helper de windows ---
  if (process.platform === 'win32') {
    const estado = await docker(['version'])
    void estado
    chequeos.push({
      nombre: 'Helper de Windows',
      ok: true,
      detalle:
        'Verificá con "sc query EchoChamberHelper" (como administrador). ' +
        'Se instala con helper-windows\\instalar.ps1.',
    })
  }

  return { chequeos, todoOk: chequeos.every((c) => c.ok) }
}
