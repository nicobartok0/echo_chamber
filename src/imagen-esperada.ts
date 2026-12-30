/**
 * El digest de la imagen que se construyó desde el repositorio.
 *
 * Lo actualiza `contenedor/publicar-imagen.sh` cuando publica la imagen.
 * Si está vacío, la verificación se omite (todavía no se publicó nada).
 *
 * Ver docs/specs/009_integridad_de_la_imagen.md.
 */
export const DIGEST_ESPERADO =
  'sha256:a3a785d2eee067e7f231d89fe754eb4171d08f54cf39472169c7579a873a0f39'
