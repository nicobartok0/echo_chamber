# Echo Chamber

Cápsula de eco para la evaluación de desarrollo: corre en la máquina del alumno, dentro de un
entorno cerrado y reproducible del que no se puede salir, y reporta al **Echo Server** todo lo que
el alumno hace durante la sesión.

## Documentación

| Qué                                    | Dónde                                     |
| -------------------------------------- | ----------------------------------------- |
| Comportamiento (el "qué")              | [`docs/specs/`](docs/specs)               |
| Decisiones de arquitectura (el "cómo") | [`docs/architecture/`](docs/architecture) |
| Contrato con Echo Server               | [`shared/`](shared)                       |

## Desarrollo

Requisitos: Node 24 o superior.

```bash
npm install        # el postinstall deja descargado el binario de Electron
npm run dev      # levanta la app en modo ventana de prueba
npm test         # tests
npm run lint     # eslint
npm run typecheck
npm run build    # compila main, preload y renderer a out/
npm run dist     # genera el instalador en release/
```

Electron 45 no descarga su binario en el `postinstall`: lo baja al primer uso. El
`postinstall` de este proyecto se encarga de dejarlo listo, así que `npm run dev` anda de una.
Para saltear esa descarga (por ejemplo en la CI) está `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.

La dirección del Echo Server se configura en el **archivo de configuración**
(`%APPDATA%\echo-chamber\config.json` en Windows, `~/.config/echo-chamber/config.json` en
Linux) o con la variable de entorno `ECHO_SERVIDOR_URL` (por defecto
`ws://127.0.0.1:8720`):

```json
{ "servidor": "ws://192.168.10.47:8720" }
```

## Estructura

```
src/
├── main/       proceso principal: ventana, sesión, configuración
├── preload/    única superficie de IPC hacia el renderer
├── renderer/   aviso de privacidad y login
├── session/    cliente WebSocket, búfer local y estado de la sesión
├── monitor/    clasificación de eventos sospechosos y críticos
├── helper/     cliente del helper de Windows y políticas de sesión
└── contrato/   tipos generados y validación contra el esquema

helper-windows/  el servicio de Windows (C#) que bloquea las combinaciones
                  del sistema operativo. Se compila e instala con
                  `helper-windows/instalar.ps1` (como administrador).
contenedor/      la imagen del entorno de trabajo y el daemon monitor
```

## Contrato compartido

`shared/` está replicado **idéntico** en `echo_chamber` y `echo_server`. Los tipos de TypeScript se
generan desde el JSON Schema:

```bash
npm run contrato:generar   # regenera src/contrato/tipos.ts
npm run contrato:check      # falla si el archivo generado está desactualizado
npm run contrato:verificar  # compara /shared/ con el del otro repo
```

## Probarlo con dos máquinas

La guía de la prueba completa (server en una PC, chamber en una laptop con
Windows) está en [`docs/PRUEBA-MANUAL.md`](docs/PRUEBA-MANUAL.md).

## Estado

Scaffolding. Lo que todavía no está implementado está trackeado en
[las issues del repo](https://github.com/nicobartok0/echo_chamber/issues).
