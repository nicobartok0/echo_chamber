# /shared — Contrato entre Echo Chamber y Echo Server

Este directorio contiene el contrato compartido entre Echo Chamber (la máquina del alumno) y Echo Server (la máquina del profesor).

## Contenido

- `eventos.md`: sobre de mensajes, catálogo de tipos de mensaje, catálogo de hitos, catálogo de eventos sospechosos y de actividad sospechosa crítica, estados de sesión y layout de archivos del reservorio.

## Reglas

- El contenido de este directorio es **idéntico** en `nicobartok0/echo_chamber` y en `nicobartok0/echo_server`. Cualquier cambio se replica en ambos repositorios.
- Los `docs/specs/` de cada repo describen el **comportamiento** de cada módulo; este directorio describe el **contrato** entre ambos.
- Cuando el contrato cambia, se actualizan las specs que dependan de él en el mismo cambio.
