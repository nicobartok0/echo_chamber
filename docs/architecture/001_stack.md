# ADR-001: Stack de implementación

- **Estado**: Aceptada
- **Fecha**: 2026-12-19
- **Módulo principal**: Ambos (echo_chamber, echo_server)
- **Specs relacionadas**: todas

## Contexto

Echo son dos aplicaciones de escritorio que se comunican por red local:

- **Echo Chamber** corre en la máquina del alumno (Windows). Debe mostrar un entorno de trabajo en pantalla completa, capturar teclas y portapapeles a nivel de sistema, inhibir combinaciones de teclas del sistema operativo, y enviar eventos en vivo a un servidor.
- **Echo Server** corre en la máquina del profesor. Debe tener un panel con la lista de sesiones en vivo, notificaciones de eventos sospechosos, un visor de pantalla y un portal de registro web, además de persistir datos y archivos.

Ambos necesitan UI rica, streaming de video y captura de eventos del sistema. El proyecto es mantenido por una persona (el profesor), así que la continuidad del stack entre los dos módulos importa más que la idoneidad de cada lenguaje.

## Decisión

**Electron + TypeScript en los dos módulos.**

- **echo_chamber**: app Electron que corre en pantalla completa (kiosk), con `contextIsolation` habilitado y `preload` como única superficie de IPC. La lógica sensible (validador, credenciales) vive en el proceso principal (Node), nunca en el renderer.
- **echo_server**: app Electron (panel) que en el mismo proceso levanta un servidor HTTP + WebSocket para las conexiones del chamber y el portal de registro.
- **Persistencia**: `better-sqlite3` en el Echo Server (ver [ADR-008](008_persistencia_y_reservorio.md)).
- **Tests**: Vitest. Los tipos del contrato compartido en `/shared/` se consumen como tipos TypeScript en ambos módulos, de modo que un cambio de contrato rompe la compilación de los dos lados.
- **Packaging**: `electron-builder` (NSIS para Windows).

## Alternativas consideradas

- **Python + PySide/Qt**: excelente para hooks de sistema (teclado, portapapeles), que es el punto más delicado del chamber, pero el panel del server y el visor de pantalla en vivo son mucho más tediosos de construir, y obliga a mantener dos stacks y dos formatos de contrato.
- **Server como backend web + panel en navegador**: reduce el código de escritorio del server, pero el chamber sigue necesitando una app de escritorio nativa; además el panel perdería la identidad de "aplicación de escritorio" del resto del sistema.
- **Tauri**: menor consumo y mayor seguridad por defecto, pero la integración con hooks de bajo nivel de Windows/X11 y con el contenedor es más manual, y el ecosistema de streaming de pantalla es más pobre.

## Consecuencias

- Un solo lenguaje, un solo runtime y un solo toolchain entre chamber y server. El contrato de `/shared/` se tipa una vez y se usa en ambos.
- Electron pesa: cada app distribuida ronda los 100–150 MB. Se acepta por la productividad y la familiaridad con el stack.
- El chamber se instala en 30 máquinas del laboratorio (ver [ADR-009](009_distribucion_e_instalacion.md)), así que el instalador tiene que ser reproducible y automatizable.
- El renderer del chamber no debe tener acceso a módulos de Node sin pasar por el `preload`: es la frontera de seguridad interna de la app.
