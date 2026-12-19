# ADR-007: Pantalla en vivo bajo demanda

- **Estado**: Aceptada
- **Fecha**: 2026-12-19
- **Módulo principal**: Ambos (echo_chamber, echo_server)
- **Specs relacionadas**: `002_monitoreo` (chamber), `002_monitoreo_multiple` (server)

## Contexto

El profesor tiene que poder ver, **en vivo**, la pantalla del alumno que elija. El dominio-setting es explícito:

- con ~30 alumnos en simultáneo **no hace falta transmitir todas las pantallas al mismo tiempo**: sólo cuando el profesor elige meterse a ver una pantalla;
- **no se graba**: la pantalla no queda persistida, es evidencia en vivo y nada más;
- el streaming se activa bajo demanda y se corta cuando el profesor deja de mirar.

## Decisión

**El chamber ya tiene que mostrar el contenedor al alumno en su kiosk, así que el stream de pantalla del contenedor se reutiliza tal cual.**

- El contenedor expone su display por un servidor de streaming (VNC) local.
- El **chamber** consume ese stream como cliente para mostrarlo en la kiosk del alumno.
- Cuando el server envía el mensaje `streaming { activo: true }` para esa sesión, el chamber **reenvía los frames al Echo Server** (ver [ADR-004](004_transporte_y_contrato.md)), que los dibuja en el visor del panel.
- Cuando llega `streaming { activo: false }` o el profesor cierra el visor, el chamber deja de reenviar.
- **Sólo una sesión se transmite a la vez.** El server rechaza una segunda solicitud simultánea.
- **Ningún frame se persiste** en disco: ni el server ni el chamber guardan video.
- Parámetros de referencia: ~10 fps, resolución reducida (1280×720), recompresión JPEG/WebP de baja calidad para que el consumo de ancho de banda sea bajo.

## Alternativas consideradas

- **Capturar la pantalla desde el host Windows con ffmpeg/DXGI y mandar JPEGs**: más simple de implementar, pero se pierde la fidelidad de lo que el alumno ve (el contenido del contenedor renderizado) y agrega un segundo camino de captura que hay que mantener sincronizado con el que ya usa el kiosk.
- **WebRTC**: mejor latencia y calidad, pero suma una pila considerable (servidor STUN/TURN o ICE over LAN, renegociación por sesión) para un caso de uso de un único espectador sobre red local.
- **Enviar los eventos del monitor y no la pantalla**: no cumple con el requisito de ver la pantalla del alumno.

## Consecuencias

- El "botón con forma de monitor" del panel es barato: el server ya tenía el stream, sólo hay que pedirlo.
- El ancho de banda del server se mantiene acotado a una pantalla, con ~30 sesiones keylogeando en paralelo.
- Como el stream es el mismo que ve el alumno, **el profesor ve exactamente lo que ve el alumno**, sin sorpresas.
- El chamber tiene que mantener el cliente de streaming siempre activo (aunque no reenvía nada): es el mismo proceso que ya necesita para la kiosk.
- Al no grabarse, la evidencia de una sesión es el keylog, el log de eventos y los snapshots de portapapeles, no el video. Es una decisión de privacidad explícita.
- Si el alumno cierra el chamber, el stream termina y el panel lo refleja como sesión desconectada.
