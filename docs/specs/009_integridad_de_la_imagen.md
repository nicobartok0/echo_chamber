# 1. Contexto y objetivos

La imagen del contenedor es el entorno donde se rinde el examen: adentro están el daemon monitor, el proxy con la allowlist, code-server y las políticas del navegador. **Si la imagen estuviera modificada, todas las garantías se caen**: un daemon alterado puede no registrar lo que el alumno hace, un proxy modificado puede copiar datos, y la evidencia que el profesor revisa deja de servir.

Además, la imagen **viaja entre máquinas** (un registry, un pendrive), así que hay que poder verificar que la que llega a la máquina del alumno es exactamente la que el profesor construyó.

Este spec define cómo se verifica la integridad de la imagen.

# 2. Definiciones

Imagen: La imagen de contenedor del chamber (`echo-chamber:latest`).

Digest de la imagen: Identificador del contenido de la imagen (sha256). Dos imágenes con el mismo digest son la misma imagen, byte a byte.

Digest esperado: El digest de la imagen que se construyó desde el repositorio, registrado en el repositorio (`src/imagen-esperada.ts`).

Verificación: La comparación entre el digest de la imagen local y el digest esperado.

Fuente confiable: El repositorio del profesor, o el registry que él controla.

# 3. Comportamiento esperado

## 3.1. Una sola fuente

- La imagen se construye **únicamente** desde el `Dockerfile` del repositorio.
- No se aceptan imágenes de terceros ni construidas a mano en la máquina del laboratorio.

## 3.2. El digest esperado vive en el repositorio

- El digest de la imagen publicada queda registrado en el repositorio (`src/imagen-esperada.ts`).
- **Sólo lo actualiza el script de publicación** (`contenedor/publicar-imagen.sh`), que además deja el cambio para commitear.
- El digest viaja con la imagen: el script escribe el digest que publica, y el que se descarga en la laptop se compara contra ese valor.

## 3.3. El chamber verifica antes de correr

- Antes de levantar el contenedor, el chamber compara el digest de la imagen local con el esperado.
- **Si no coinciden, el chamber no levanta el contenedor** y explica por qué: dice cuál tiene y cuál esperaba.
- Para desarrollo hay una salida: `ECHO_PERMITIR_IMAGEN_NO_VERIFICADA=1`, que **deja rastro en el log** (no es silenciosa).
- La verificación es por digest, no por nombre: cambiar el tag no alcanza para esquivarla.

## 3.4. El diagnóstico lo muestra

- `echo-chamber doctor` informa el digest de la imagen local, el esperado y si coinciden.
- Si no hay imagen local, avisa que hace falta cargarla.

## 3.5. Qué cubre y qué no

Cubre: una imagen alterada en la máquina del alumno, o una imagen que no es la que se construyó.

**No** cubre: un repositorio comprometido, una máquina de compilación comprometida o una cuenta de registry comprometida. Eso es riesgo propio del profesor y no lo resuelve el chamber.

# 4. Casos borde

- **La imagen se reconstruyó localmente y el digest cambió**: el script de publicación actualiza el archivo del repositorio; hay que commitearlo.
- **La imagen viene de un registry**: el digest se compara contra el publicado, no contra el de la máquina.
- **El digest esperado está vacío** (todavía no se publicó nada): la verificación se omite y se avisa por consola.
- **El registro no se puede alcanzar**: el chamber no hace pull (la imagen se carga a mano), así que sigue pudiendo usarla.
- **La imagen está pero con otro nombre**: la comparación es por digest, así que el nombre no importa.

# 5. Fuera del alcance

Firmar la imagen con cosign: es una opción más fuerte (attestation de que la construyó el profesor), pero suma una herramienta y un servicio de firma. Queda como mejora para más adelante.

Commits firmados en el repositorio: es otra capa, del mismo tipo.

El registro de las imágenes en el registry (que se sepa cuál es la buena): por ahora el digest esperado en el repositorio cumple esa función.
