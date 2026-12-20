# Arquitectura — Decisiones de arquitectura (ADR)

Este directorio registra las decisiones de arquitectura de Echo Project, en formato ADR (Architecture Decision Record): **una decisión por archivo**, con su contexto, alternativas y consecuencias.

## Índice

| ADR                                      | Título                                                        | Estado   | Módulo principal |
| ---------------------------------------- | ------------------------------------------------------------- | -------- | ---------------- |
| [001](001_stack.md)                      | Stack de implementación                                       | Aceptada | Ambos            |
| [002](002_aislamiento_chamber.md)        | Aislamiento del chamber en Windows                            | Aceptada | Chamber          |
| [003](003_entorno_de_trabajo.md)         | Entorno de trabajo del alumno                                 | Aceptada | Chamber          |
| [004](004_transporte_y_contrato.md)      | Transporte y contrato entre módulos                           | Aceptada | Ambos            |
| [005](005_red_y_allowlist.md)            | Control de red y dominios permitidos                          | Aceptada | Chamber          |
| [006](006_jerarquia_de_privilegios.md)   | Jerarquía de privilegios dentro del chamber                   | Aceptada | Chamber          |
| [007](007_pantalla_en_vivo.md)           | Pantalla en vivo bajo demanda                                 | Aceptada | Ambos            |
| [008](008_persistencia_y_reservorio.md)  | Persistencia del Echo Server y reservorio                     | Aceptada | Server           |
| [009](009_distribucion_e_instalacion.md) | Distribución e instalación en el laboratorio                  | Aceptada | Chamber          |
| [010](010_daemon_monitor.md)             | Arquitectura del daemon monitor                               | Aceptada | Chamber          |
| [011](011_exclusion_de_foco.md)          | Monitoreo con exclusion de foco (credenciales de GitHub)      | Aceptada | Chamber          |
| [012](012_display_del_contenedor.md)     | El alumno interactua con el contenedor a traves de su display | Aceptada | Chamber          |

## Reglas

- Una decisión por archivo.
- Si una decisión cambia, se agrega un archivo nuevo con el mismo número y versión nueva, y el anterior se marca como `Reemplazada`. No se borra el historial.
- El contenido de este directorio es una **copia idéntica** en `echo_chamber` y `echo_server`: cualquier cambio se replica en ambos repositorios.
- Las specs de `docs/specs/` describen el **qué**; estos ADR describen el **cómo**. Si un ADR contradice una spec, manda la spec y hay que corregir el ADR.

## Contexto

Decisiones tomadas el 19/12/2026, a partir de las specs de `docs/specs/` de ambos repositorios y del contrato compartido en `/shared/`.
