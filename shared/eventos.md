# Contrato de eventos: Echo Chamber / Echo Server

Fuente de verdad del contrato compartido. Copia idéntica en `echo_chamber` y `echo_server`.

## 1. Sobre de mensajes

Todo mensaje que viaja entre el chamber y el server usa el mismo sobre, en JSON:

```json
{
  "tipo": "<tipo de mensaje>",
  "sesion_id": "<id de sesión>",
  "mail": "<correo institucional del alumno>",
  "timestamp": "<ISO 8601 en UTC>",
  "payload": {}
}
```

El server es la autoridad sobre el reloj de la sesión: los `timestamp` que se generan en el chamber son informativos y el server los conserva tal cual llegan.

## 2. Tipos de mensaje

| tipo              | dirección        | payload                                    | propósito                                                                                                  |
| ----------------- | ---------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `autenticar`      | chamber → server | `key`, `mail`, `contrasena`                | Primer mensaje del chamber: pide abrir la sesión.                                                          |
| `autenticado`     | server → chamber | `sesion_id`, `rol`, `endpoints_permitidos` | El server aceptó la sesión, asigna el `sesion_id` y manda el ruleset de endpoints del auspicio (SPEC 007). |
| `reglaset`        | server → chamber | `endpoints_permitidos`                     | El profesor cambió las reglas de acceso a endpoints durante el examen.                                     |
| `error`           | server → chamber | `codigo`, `mensaje`                        | El server rechazó algo. Ver §2.1 para los códigos.                                                         |
| `hito`            | chamber → server | `hito`, `nombre`                           | Se alcanzó un hito de la sesión.                                                                           |
| `evento`          | chamber → server | `evento`, `severidad`, `detalle`           | Ocurrió un evento sospechoso o una actividad sospechosa crítica.                                           |
| `keystrokes`      | chamber → server | `teclas`                                   | Lote de teclas capturadas por el keylogger.                                                                |
| `clipboard`       | chamber → server | `contenido`                                | Snapshot del portapapeles al momento de una copia.                                                         |
| `archivo`         | chamber → server | `ruta`, `tipo`                             | Se creó una carpeta o un archivo.                                                                          |
| `comando`         | chamber → server | `comando`, `resultado`                     | Comando ejecutado por el alumno en la terminal y su desenlace.                                             |
| `estado`          | chamber → server | `estado`                                   | Cambio de estado de la sesión.                                                                             |
| `consentimiento`  | chamber → server | `timestamp`                                | El alumno aceptó el aviso de privacidad previo al login.                                                   |
| `firma`           | chamber → server | `validado`, `repositorio`                  | Firma de la entrega.                                                                                       |
| `peticion_firma`  | daemon → chamber | `id`, `repositorio`                        | El alumno ejecutó `sign <repositorio>`; el chamber decide si la entrega es válida.                         |
| `respuesta_firma` | chamber → daemon | `id`, `repositorio`, `validado`, `motivo`  | La respuesta: el daemon la muestra en la terminal del alumno.                                              |
| `pantalla`        | chamber → server | `frame`                                    | Fotograma de la pantalla del chamber (sólo bajo demanda del profesor).                                     |
| `streaming`       | server → chamber | `activo`                                   | El server pide o deja de pedir el streaming de pantalla de esa sesión.                                     |

### 2.1. Códigos de error

| código                   | significado                                                                    |
| ------------------------ | ------------------------------------------------------------------------------ |
| `credenciales_invalidas` | El mail o la contraseña no coinciden con el registro.                          |
| `key_invalida`           | La key de auspicio no existe.                                                  |
| `auspicio_inactivo`      | No hay auspicio de sesión activo en el servidor.                               |
| `sesion_expirada`        | Se agotó la ventana de gracia de 20 minutos: la sesión ya no se puede retomar. |
| `mensaje_invalido`       | El mensaje recibido no cumple el esquema del contrato.                         |
| `error_interno`          | Error inesperado del servidor.                                                 |

### 2.2. Reglas de acceso a endpoints (ruleset)

Una regla de acceso habilita un destino para el alumno, ademas de GitHub:

```json
{
  "host": "api.um.edu.ar",
  "prefijo_camino": "/v2",
  "prefijo_secreto": "um-",
  "descripcion": "API de ejercicios del curso"
}
```

- `host`: obligatorio. El filtro es por nombre de host, nunca por IP.
- `prefijo_camino`: opcional. Acota la regla a un camino.
- `prefijo_secreto`: opcional. Texto que el daemon redacta en el keylog.
- `descripcion`: opcional. Para que el profesor se ubique.

El ruleset viaja en `autenticado` y se puede actualizar con `reglaset`.
Ver la spec `007_ruleset_de_endpoints` (chamber).

### 2.3. El flujo de la firma

1. El alumno escribe `sign "examen"` en la terminal del contenedor.
2. El comando `sign` deja la petición en `/run/echo/firma.peticion` y espera la respuesta.
3. El daemon la lee y le manda `peticion_firma` al chamber.
4. El chamber decide: la entrega es válida si hubo un push exitoso de ese repositorio, la sesión no se interrumpió y no hubo intentos de salida.
5. El chamber responde `respuesta_firma` (que el daemon muestra en la terminal) y manda `firma` al Echo Server, que la registra y la guarda en el reservorio.

## 3. Catálogo de hitos

| id                     | etiqueta visible              | condición                                                |
| ---------------------- | ----------------------------- | -------------------------------------------------------- |
| `sesion_abierta`       | Sesión abierta                | El alumno autenticó mail, contraseña y key de sesión.    |
| `repositorio_clonado`  | Repositorio (nombre) clonado  | `git clone` terminó exitosamente.                        |
| `repositorio_pusheado` | Repositorio (nombre) pusheado | `git push` terminó exitosamente.                         |
| `sesion_firmada`       | Sesión firmada                | El alumno ejecutó `sign` y el validador emitió la firma. |
| `sesion_cerrada`       | Sesión cerrada                | El chamber terminó (con o sin firma).                    |

El detalle (`nombre`) lleva el nombre del repositorio involved.

## 4. Catálogo de eventos sospechosos

Severidad `sospechoso` (advertencia amarilla en el panel del profesor):

| id                      | condición                                                               |
| ----------------------- | ----------------------------------------------------------------------- |
| `intento_alt_tab`       | El alumno intentó cambiar de ventana.                                   |
| `intento_alt_shift_tab` | El alumno intentó cambiar de ventana hacia atrás.                       |
| `tecla_windows`         | El alumno presionó la tecla Windows.                                    |
| `aplicacion_bloqueada`  | El alumno intentó abrir una aplicación no permitida dentro del chamber. |
| `salida_red_bloqueada`  | El alumno intentó salir de la red permitida (sólo se permite GitHub).   |

Severidad `critico` (alerta roja, siempre notificada al profesor):

| id                        | condición                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------- |
| `intento_cierre_app`      | El alumno intentó cerrar el chamber (alt + F4, `exit`, `shutdown`, `ctrl + alt + del`).           |
| `intento_task_manager`    | El alumno intentó abrir el Administrador de tareas (ctrl + shift + esc).                          |
| `intento_matar_monitor`   | El alumno intentó terminar o alterar un proceso de monitoreo o validación.                        |
| `reconexion_misma_sesion` | El chamber se cerró y el alumno volvió a entrar a la misma sesión dentro de la ventana de gracia. |
| `firmar_sin_push`         | El alumno intentó firmar sin un push exitoso previo.                                              |

## 5. Estados de sesión

| id             | descripción                                                           |
| -------------- | --------------------------------------------------------------------- |
| `abierta`      | El alumno autenticó y la sesión está en curso.                        |
| `interrumpida` | El chamber se cerró sin firmar; la sesión queda en ventana de gracia. |
| `expirada`     | Pasaron los 20 minutos de gracia sin que el alumno volviera a entrar. |
| `firmada`      | El validador emitió la firma.                                         |
| `cerrada`      | El chamber terminó y la información de sesión quedó guardada.         |

Una sesión sólo es entregable como válida si su estado final es `firmada`.

## 6. Red y dominios permitidos

Dentro del chamber, la única red de destino permitida es GitHub. El chamber provee dos vías de acceso: git por CLI y un navegador restringido a los dominios de GitHub.

| dominio                         | uso                                                                                     |
| ------------------------------- | --------------------------------------------------------------------------------------- |
| `github.com`                    | web de GitHub: fork del repositorio del examen, generación de token de acceso personal. |
| `api.github.com`                | API de GitHub.                                                                          |
| `codeload.github.com`           | descarga de contenidos de repositorios.                                                 |
| `objects.githubusercontent.com` | objetos y releases.                                                                     |
| `githubusercontent.com`         | contenido de usuario (avatares, blobs).                                                 |

Cualquier otro destino se bloquea a nivel de red y queda registrado como evento sospechoso `salida_red_bloqueada`.

## 7. Layout de archivos en el reservorio

```
<reservorio>/<auspicio>/<APELLIDO_NOMBRE>/
├── sesion.json              # mail, nombre, apellido, inicio, fin, estado, hitos, firma
├── eventos.log              # log de eventos del monitor (hitos + eventos sospechosos)
├── keylog.txt               # teclas presionadas por el alumno
└── clipboard_snapshots.txt  # snapshots del portapapeles, separados por líneas horizontales
```

El contenido de `sesion.json` incluye la firma recibida del chamber: `validado` (booleano), `repositorio` firmado, `hitos` de la sesión y los timestamps correspondientes. Incluye también el timestamp de aceptación del aviso de privacidad.
