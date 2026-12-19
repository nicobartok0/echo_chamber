# ADR-005: Control de red y dominios permitidos

- **Estado**: Aceptada
- **Fecha**: 2026-12-19
- **Módulo principal**: echo_chamber
- **Specs relacionadas**: `001_encapsulamiento_de_entorno` (chamber), `002_monitoreo` (chamber)
- **Contrato**: `/shared/eventos.md` § "Red y dominios permitidos"

## Contexto

El objetivo declarado del proyecto es que el alumno no pueda usar Internet, agentes ni herramientas de inteligencia artificial. Al mismo tiempo, tiene que poder clonar y pushear a GitHub, y usar el navegador de GitHub para hacer el fork del repositorio del examen y generar su token de acceso personal.

El bloqueo tiene que ser **real**, no una restricción de la aplicación: el alumno tiene una terminal completa y puede ejecutar `curl`, `pip install`, `npm install` o lo que quiera.

## Decisión

**Allowlist de red aplicada dentro del contenedor, con política DROP por defecto.**

1. **Firewall del contenedor** (`nftables`/`iptables`): todo el tráfico saliente se bloquea por defecto y sólo se permite el tráfico de la allowlist.
2. **Allowlist de dominios** (definida en `/shared/eventos.md`): `github.com`, `api.github.com`, `codeload.github.com`, `objects.githubusercontent.com`, `githubusercontent.com`.
3. **Resolución de nombres**: el DNS del contenedor sólo resuelve esos dominios; cualquier otro nombre falla. Los destinos permitidos se resuelven a IP al inicio de la sesión y la regla del firewall se actualiza (los rangos de GitHub son estables).
4. **Proxy HTTP/HTTPS local** para el navegador embebido: sólo reenvía a los dominios permitidos.
5. **Todo intento de salida a otro destino** se registra como evento sospechoso `salida_red_bloqueada`.

La allowlist es configurable por el profesor (archivo de configuración del chamber), de modo que ampliar los dominios sea un cambio explícito y no un defaults abierto.

## Alternativas consideradas

- **Sin firewall, sólo bloqueo por DNS (sinkhole)**: trivial de implementar, pero un alumno con `curl` a una IP literal o con un resolver propio lo evade. Se descarta.
- **Proxy único para todo el tráfico del contenedor**: más simple de configurar y de auditar (log de URLs), pero el proxy no protege contra conexiones directas que esquiven el proxy; hace falta el firewall igual. Se usa el proxy **complementado** con el firewall, no en lugar de él.
- **Allowlist a nivel de aplicación (sólo el navegador)**: no alcanza, porque la terminal del alumno es un camino directo a la red.

## Consecuencias

- El bloqueo es verificable: `curl https://example.com` falla dentro del chamber y queda registrado.
- **No hay acceso a PyPI ni a ningún gestor de paquetes.** Los ejercicios de Programación I deberían poder resolverse con la librería estándar de Python. Si el profesor necesita instalar dependencias, tiene que agregar el dominio a la allowlist de forma explícita antes del examen.
- La resolución de nombres puede quedar desactualizada si GitHub cambia de infraestructura: la allowlist se revisa al inicio de cada sesión y los dominios se documentan en un solo lugar (`/shared/eventos.md`).
- El proxy del navegador y el firewall del contenedor tienen que quedar consistentes entre sí: si el proxy permite un host que el firewall no, o al revés, el comportamiento es confuso. Es un punto a testear.
