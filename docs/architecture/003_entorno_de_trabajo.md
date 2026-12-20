# ADR-003: Entorno de trabajo del alumno

- **Estado**: Aceptada
- **Fecha**: 2026-12-19
- **Módulo principal**: echo_chamber
- **Specs relacionadas**: `001_encapsulamiento_de_entorno` (chamber)

## Contexto

Dentro del chamber el alumno tiene que poder:

- editar código con **Visual Studio Code** (el manejo de GitHub y de las herramientas de desarrollo es parte de lo que se evalúa),
- trabajar con una **terminal con comandos de Ubuntu**,
- usar **git por CLI** para clonar, configurar su identidad, hacer add/commit/push,
- y contar con un **navegador restringido a GitHub** para hacer el fork del repositorio del examen y generar su token de acceso personal.

## Decisión

El entorno de trabajo del alumno es el siguiente conjunto dentro del contenedor:

| Herramienta | Decisión                                                                                                                                                                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Editor      | **code-server** (Visual Studio Code servido en el navegador), dentro del display del contenedor y visible en la kiosk por VNC, con la extensión **ms-python.python** instalada y preconfigurada (ver [ADR-012](012_display_del_contenedor.md)) |
| Terminal    | `bash` + `git` + `python3` del contenedor, con la terminal integrada de code-server                                                                                                                                                            |
| Navegador   | Chromium dentro del display del contenedor, con proxy propio que sólo permite dominios de GitHub (ver [ADR-005](005_red_y_allowlist.md))                                                                                                       |
| Git         | `git` CLI del contenedor; el alumno configura su propia identidad y su token de acceso                                                                                                                                                         |

code-server se usa sin marketplace de extensiones (la imagen del contenedor trae sólo lo necesario) y sin telemetría.

## Alternativas consideradas

- **VS Code de escritorio dentro del contenedor**: es exactamente lo que usa el alumno en el laboratorio, pero las apps de escritorio dentro de contenedores con display virtual son frágiles (resolución, escalado, foco de teclado) y no hay modo kiosk nativo.
- **Monaco embebido en la app Electron**: control máximo y menor consumo, pero el editor se ve distinto a VS Code y hay que construir a mano la integración de archivos, terminal y sistema de tareas. Se descarta porque el examen evalúa justamente el manejo de herramientas reales.

## Consecuencias

- El alumno ve la misma interfaz de VS Code que en el laboratorio, lo cual evita ruido en la evaluación.
- La extensión de Python arrastra la dependencia de `python3` en el contenedor: se preinstala y se documenta la versión.
- **La extensión de Python puede querer descargar paquetes de PyPI, y PyPI no está en la allowlist de red** (ver [ADR-005](005_red_y_allowlist.md)). Los ejercicios de Programación I deberían poder resolverse con la librería estándar. Si el profesor necesita instalar dependencias durante un examen, tiene que ampliar la allowlist de forma explícita.
- La imagen del contenedor crece con code-server, la extensión de Python y Chromium (del orden de 1–2 GB). Se distribuye una imagen ya construida (ver [ADR-009](009_distribucion_e_instalacion.md)).
- code-server es una redistribución de VS Code bajo licencia MIT; la extensión `ms-python.python` tiene su propia licencia. Hay que verificar las condiciones de uso en el contexto de un uso académico.
