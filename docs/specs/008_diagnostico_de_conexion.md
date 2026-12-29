# 1. Contexto y objetivos

Hoy, si el chamber no logra conectarse con el Echo Server, el alumno y el profesor ven una sola cosa: _"Conexión con el servidor: desconectado"_. No se sabe si:

- la dirección del server está mal puesta (el valor por defecto es `127.0.0.1`),
- el server no está corriendo,
- el firewall de la máquina del profesor bloquea el puerto,
- la red del laboratorio no los une,
- o el server está pero rechaza las credenciales.

En una prueba con dos máquinas, esa ambigüedad convierte un problema de dos minutos en una hora de prueba y error. Con la variable de entorno mal puesta (el chamber seguía apuntando a `127.0.0.1`, o sea a sí mismo), no hubo ninguna señal visible y hubo que diagnostics desde la otra máquina.

Este spec define los mensajes que el chamber muestra para que **cada falla se pueda diagnosticar de un vistazo**, sin necesidad de leer logs.

# 2. Definiciones

URL del servidor: La dirección contra la que el chamber intenta conectarse. Se muestra siempre en pantalla.

Modo de falla: La categoría del problema, deducida por el chamber: `sin_servidor`, `sin_respuesta`, `direccion_invalida`, `autenticacion`, `sesion_expirada`, `otro`.

Aviso de conexión: El mensaje que el chamber muestra al alumno cuando no puede abrir sesión. **No forma parte del contrato** con el Echo Server: es un mensaje de interfaz, no un evento de sesión.

# 3. Comportamiento esperado

## 3.1. La URL siempre visible

- El login muestra la URL del servidor que se está usando.
- Si la URL es el valor por defecto (`127.0.0.1`), el aviso lo dice: _"estás intentando conectarte a esta misma máquina"_.
- El aviso de conexión incluye la URL.

## 3.2. Un mensaje por modo de falla

| Modo                 | Cuándo                                          | Mensaje al alumno                                                                                                                              |
| -------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `direccion_invalida` | la URL no es parseable                          | _"La dirección del servidor no es válida: `<url>`"_                                                                                            |
| `sin_servidor`       | conexión rechazada                              | _"No hay ningún servidor de Echo en `<url>`. ¿Está corriendo? ¿La dirección es correcta?"_                                                     |
| `sin_respuesta`      | la conexión se abre pero no responde a tiempo   | _"El servidor de `<url>` no responde. Puede ser el firewall o la red."_                                                                        |
| `autenticacion`      | el server responde y rechaza credenciales o key | El mensaje del server, textual: _"Mail o contraseña incorrectos"_, _"La key de sesión no existe"_, _"No hay ningún auspicio de sesión activo"_ |
| `sesion_expirada`    | la sesión del alumno ya no se puede retomar     | _"Tu sesión venció. Habla con el profesor para empezar una nueva."_                                                                            |
| `otro`               | cualquier otro fallo                            | _"No pude conectarme con el servidor. Probá de nuevo."_                                                                                        |

Los modos `autenticacion` y `sesion_expirada` provienen del mensaje `error` del Echo Server, que ya existe en el contrato. Los demás los deduce el chamber del error de red.

## 3.3. Reintentar

- El chamber reintenta solo, con espera creciente, hasta un máximo de cinco minutos.
- Mientras reintenta, el aviso muestra _"Reintentando…"_ y desde cuándo.
- Hay un botón **"Reintentar ahora"**, que reinicia el intento en el momento.
- El aviso de error **nunca** interrumpe el reintento automático.

## 3.4. Detalle técnico aparte

- El detalle técnico (pila del error, código de socket) va a la **consola del proceso** del chamber, no a la pantalla del alumno: sirve para el profesor, y no asusta al alumno.
- El chamber registra en su log un evento por cada cambio de modo de falla, para poder reconstruir qué pasó.

# 4. Casos borde

- **La URL cambia mientras el chamber está corriendo**: se usa la nueva y se reinician los reintentos.
- **El server se cae y vuelve**: el chamber muestra el aviso mientras está caído y reconecta solo; cuando vuelve, el aviso desaparece.
- **El server responde pero el handshake falla** (por ejemplo, una versión del contrato distinta): el modo es `otro`, con el detalle técnico en la consola.
- **El alumno ya está dentro de una sesión y el server la rechaza**: el mensaje es el del server (`autenticacion` o `sesion_expirada`), no un error de red.
- **Hay varios servers en la red**: la URL es explícita, así que el chamber va siempre al que le dijeron.

# 5. Fuera del alcance

El diagnóstico de la red entre máquinas (eso lo hace el profesor con `ping`, `Test-NetConnection` o `nmap`): el chamber sólo puede decir que no llega.

La configuración de la URL: se hace por el archivo de configuración o por variable de entorno, no desde la interfaz del alumno.

El watcher del container (`echo-chamber doctor`): es una herramienta aparte, para el profesor, no un mensaje del chamber.
