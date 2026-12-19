# ADR-008: Persistencia del Echo Server y reservorio

- **Estado**: Aceptada
- **Fecha**: 2026-12-19
- **Módulo principal**: echo_server
- **Specs relacionadas**: `001_apertura_de_sesion` (server), `003_reservorio` (server), `004_registro_alumnos` (server), `004_sesiones` (chamber)

## Contexto

El Echo Server guarda dos cosas muy distintas:

1. **Datos estructurados**: usuarios registrados (nombre, apellido, mail, hash de contraseña, rol), auspicios de sesión (nombre, key, estado) y sesiones (estado, hitos, firma, timestamps).
2. **Artefactos de la sesión**: keylog, `clipboard_snapshots.txt`, log de eventos y el `sesion.json` de cada alumno.

Los artefactos son la evidencia del examen y el profesor tiene que poder consulirlos, copiarlos o llevárselos (por ejemplo en un pendrive cuando el alumno se quedó sin internet). Tiene que estar **en disco, en un lugar conocido**, y fuera de los repositorios de Echo.

## Decisión

**SQLite para el modelo de datos + reservorio en disco para los artefactos.**

- **Base de datos**: SQLite con `better-sqlite3`, en un archivo local. Tablas: `usuarios`, `auspicios`, `sesiones` (y un resumen de hitos/eventos por sesión para el panel).
  - La contraseña del usuario se guarda **sólo como hash** (argon2 o bcrypt).
  - El primer usuario registrado queda con rol `Profesor`; el resto, `Alumno`.
- **Reservorio**: directorio en disco, con esta estructura (definida en `/shared/eventos.md`):

```
<reservorio>/<auspicio>/<APELLIDO_NOMBRE>/
├── sesion.json              # mail, nombre, apellido, inicio, fin, estado, hitos, firma
├── eventos.log              # hitos + eventos sospechosos y críticos
├── keylog.txt               # teclas presionadas
└── clipboard_snapshots.txt  # snapshots del portapapeles
```

  - `<auspicio>` es el nombre del auspicio **normalizado** (el nombre libre puede traer `/` u otros caracteres inválidos).
  - `<APELLIDO_NOMBRE>` identifica al alumno; si dos alumnos coinciden en nombre y apellido, se agrega un sufijo numérico.
- **Directorio base configurable**, con default por sistema operativo:
  - Windows: `%LOCALAPPDATA%\Echo\reservorio`
  - Linux: `~/.local/share/echo/reservorio`
- El reservorio **nunca** vive dentro de los repos de Echo.

## Alternativas consideradas

- **PostgreSQL**: innecesario para una red local con un solo profesor. Agrega instalación y un servicio más que mantener en la máquina del profesor.
- **Archivos JSON sueltos sin base**: no hay integridad referencial ni consultas cómodas (el panel necesita filtrar y ordenar sesiones).
- **Guardar los artefactos también en la base**: el keylog puede ser muy grande; meterlo en SQLite lo hace inmanejable y no mejora nada frente a archivos de texto plano.

## Consecuencias

- El backup del sistema es copiar dos cosas: el archivo de base y la carpeta del reservorio.
- El server calcula la **ventana de gracia de 20 minutos** (rodante, desde el último cierre del chamber) con su propio reloj, que es la autoridad: el chamber sólo informa cuándo se cerró.
- La escritura de los artefactos es **incremental y en vivo**: el keylog, los snapshots y el log de eventos se van escribiendo a medida que llegan, para que una caída de la máquina no deje la sesión sin evidencia.
- El path por sistema operativo se resuelve en runtime; el profesor puede apuntar el reservorio a un disco externo o a un pendrive.
- SQLite en un único archivo hace trivial copiar el estado del server para análisis posterior.
