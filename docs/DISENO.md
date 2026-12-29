# Diseño y estética

> Bloque para después de que el MVP esté funcionando.
> El objetivo no es solo que se vea bien: es que **el proyecto se sienta propio** y,
> si se puede, que tenga algo de humor. Las ideas se discuelven acá.

## Por qué va después del MVP

Primero tiene que funcionar: si un alumno no puede entrar, da igual que el login sea lindo.
Una vez que el circuito anda (entrar, trabajar, firmar, ver la evidencia), se le puede poner
una capa encima sin riesgo.

## Qué se toca

### Echo Chamber (lo que ve el alumno)

| Pantalla               | Qué hay hoy              | Qué se puede hacer                                                                        |
| ---------------------- | ------------------------ | ----------------------------------------------------------------------------------------- |
| Aviso de privacidad    | Texto sobre fondo oscuro | Una ilustración del chamber, un texto con voz propia, que se entienda igual               |
| Login                  | Formulario pelado        | Un avatar o ilustración que cambie con el estado (conectando, sesión abierta, en GitHub…) |
| Espera del contenedor  | Ventana negra            | Algo que ocupe la espera: un contador, una escena, un chiste que rotate                   |
| Avisos flotantes       | Rectángulo amarillo      | Que se sientan parte de la app y no del sistema                                           |
| Pantalla del container | El display del alumno    | Los bordes, el marco, los indicadores de estado                                           |

### Echo Server (lo que ve el profesor)

| Pantalla          | Qué hay hoy             | Qué se puede hacer                                                     |
| ----------------- | ----------------------- | ---------------------------------------------------------------------- |
| Panel             | Formularios y tablas    | Identidad visual propia, que no parezca un formulario genérico         |
| Lista de sesiones | Tabla con texto         | Estados con íconos propios (en línea, firmada, interrumpida, expirada) |
| Alertas           | Colores rojo y amarillo | Que el evento crítico se note sin ser cegador                          |
| Detalle de sesión | (pendiente)             | Cómo se presenta la evidencia de un alumno                             |

## Reglas

- **No toca el comportamiento**: ni el contrato, ni la base, ni la lógica. Solo la capa visual.
- **Accesibilidad**: contraste suficiente, tipografía legible a distancia (el profesor mira
  la pantalla desde el otro lado de un aula), y que no dependa sólo del color.
- **Liviano**: el chamber se instala en 30 máquinas. Los assets tienen que ser chicos
  (unos cientos de KB, no MB) y el chamber tiene que arrancar igual de rápido.
- **Consistente**: los dos módulos se reconocen como del mismo proyecto.
- **Probado en la máquina real**: las pantallas del laboratorio tienen otra resolución y
  escala que las del desarrollo.

## Banco de ideas

Acá van las ideas, sueltas, para discutirlas cuando llegue el momento:

<!-- Escribí las ideas acá. -->

## Pendientes

- [ ] Reunir las ideas y elegir un norte (tono, paleta, tipografía, humor).
- [ ] Assets: logo, íconos de estado, ilustraciones, tipografía.
- [ ] Aplicar al chamber (login, avisos, espera, display).
- [ ] Aplicar al server (panel, sesiones, alertas, detalle).
- [ ] Revisar en las máquinas del laboratorio (resolución, escala, arranque).
