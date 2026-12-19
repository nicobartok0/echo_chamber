# ADR-004: Transporte y contrato entre módulos

- **Estado**: Aceptada
- **Fecha**: 2026-12-19
- **Módulo principal**: Ambos (echo_chamber, echo_server)
- **Specs relacionadas**: todas
- **Contrato**: `/shared/eventos.md`

## Contexto

El Echo Server tiene que recibir, de hasta 30 sesiones en paralelo y en vivo:

- hitos y eventos (pocos, pero urgentes),
- el keylog del alumno (volumen alto, se puede agrupar),
- los snapshots de portapapeles,
- y los frames de pantalla del alumno que el profesor esté mirando.

Y a su vez tiene que **mandar** al chamber una instrucción: activar o desactivar el streaming de pantalla de una sesión.

Además, el portal de registro es una página web servida por el mismo proceso.

## Decisión

**Un único WebSocket por chamber contra el servidor HTTP/WebSocket del Echo Server, con mensajes JSON.**

- Todos los mensajes usan el sobre definido en `/shared/eventos.md`: `{ tipo, sesion_id, mail, timestamp, payload }`.
- La **autenticación ocurre en el handshake**: el chamber abre el WebSocket con la key de auspicio, el mail y la contraseña. Si la autenticación falla, el server cierra la conexión y el chamber muestra el error.
- Una vez autenticado, el `sesion_id` lo asigna el server y viaja en cada mensaje.
- El **portal de registro** es HTTP sobre el mismo proceso (mismo puerto).
- El **contrato vive en `/shared/`**, replicado en los dos repositorios, y se materializa como JSON Schemas para poder validarlo en runtime y en CI.

## Alternativas consideradas

- **REST + WebSocket**: más endpoints y más superficie, sin ventaja para un flujo de eventos push. Se descarta.
- **gRPC / protobuf**: mejor tipado y eficiente, pero requiere herramientas de codegen y proxies que no aportan nada en una red local de 30 equipos, y complica la inspección del tráfico durante el desarrollo.
- **Polling**: latencia alta y carga constante. Se descarta.

## Consecuencias

- Un solo puerto abierto en el servidor, lo que simplifica la configuración del firewall del laboratorio.
- El server debe ser **tolerante a reconexiones**: el chamber reconecta con el mismo `sesion_id` dentro de la ventana de gracia y el server no debe duplicar la sesión ni perder la información ya recibida.
- Se define un **heartbeat** (ping/pong) para detectar sesiones caídas; el server es el que cuenta los 20 minutos de gracia (ver [ADR-008](008_persistencia_y_reservorio.md)).
- El chamber necesita un **buffer local**: si se corta la conexión, los eventos se acumulan y se envían al reconectar, para no perder evidencia (ver [ADR-010](010_daemon_monitor.md)).
- Al ser JSON, el tráfico es legible y fácil de depurar con `websocat` o similar durante el desarrollo.
