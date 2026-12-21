# ADR-005: Control de red y dominios permitidos

- **Estado**: Aceptada (revisada el 2026-12-20)
- **Fecha**: 2026-12-19
- **Módulo principal**: echo_chamber
- **Specs relacionadas**: `001_encapsulamiento_de_entorno` (chamber), `002_monitoreo` (chamber)
- **Contrato**: `/shared/eventos.md` § "Red y dominios permitidos"

## Contexto

El objetivo declarado del proyecto es que el alumno no pueda usar Internet, agentes ni herramientas de inteligencia artificial. Al mismo tiempo, tiene que poder clonar y pushear a GitHub, y usar el navegador de GitHub para hacer el fork del repositorio del examen y generar su token de acceso personal.

El bloqueo tiene que ser **real**, no una restricción de la aplicación: el alumno tiene una terminal completa y puede ejecutar `curl`, `pip install`, `npm install` o lo que quiera.

## La primera versión no alcanzaba

La primera implementación de este ADR filtraba por **IP**: se resolvían los dominios permitidos y se.allowaba el tráfico hacia esas IPs con iptables. En la prueba salió a la luz un problema serio:

> `api.github.com` y `example.com` comparten rango de IP (Cloudflare). Al permitir las IPs de GitHub, **se dejaba pasar cualquier sitio hospedado en el mismo CDN**, incluidos servicios de IA.

Es un problema estructural del allowlist por IP: los CDN comparten rangos, así que "permitir la IP de GitHub" no significa "permitir GitHub".

## Decisión

**El proxy es la única salida del contenedor, y el firewall deja salir sólo al proxy.**

```
 contenedor
 ├── squid  (usuario "proxy", puerto 3128)   <- unica salida a internet
 │     └── solo los dominios de GitHub
 ├── firewall: OUTPUT DROP por defecto
 │     ├── loopback: ACCEPT
 │     ├── uid "proxy": ACCEPT          <- solo el proxy sale
 │     └── SSH (22) a los rangos de GitHub
 └── alumno: sin sudo, sin salida propia
```

1. **Squid** corre como el usuario de sistema `proxy` y sólo acepta conexiones a los dominios permitidos (`acl dstdomain .github.com .githubusercontent.com .githubassets.com .github.io`). Todo lo demás recibe un 403.
2. **iptables** aplica `OUTPUT DROP` por defecto y deja salir únicamente a los procesos del uid `proxy` (`-m owner --uid-owner`). Como el alumno no es root, no puede hacerse pasar por el proxy.
3. **Las herramientas usan el proxy**: `http_proxy`/`https_proxy` en el entorno, `git config --global http.proxy`, y `--proxy-server` en Chrome.
4. **El puente con el chamber** queda permitido: el daemon monitor escucha en el puerto 9300 dentro del contenedor y el chamber se conecta desde el host. Sin una regla que deje salir esas respuestas, el `DROP` por defecto se las comería y el chamber no recibiría nada.
5. **SSH contra GitHub** queda permitido por rangos de IP propios de GitHub (140.82.112.0/20 y otros), para que el alumno pueda usar `git@github.com:...` sin abrir la puerta a ningún otro servicio.
6. **No hay caché en disco** de lo que el alumno descarga (`cache deny all`).
7. **La allowlist es configurable** por el profesor, en un solo lugar: `contenedor/squid.conf`.

## Alternativas consideradas

- **Allowlist por IP (la primera versión)**: se descartó por el problema de los rangos compartidos de los CDN.
- **Bloqueo por DNS (sinkhole)**: trivial, pero un `curl` a una IP literal o un resolver propio lo evade. Se descarta.
- **Proxy único sin firewall**: el proxy no puede impedir que un proceso se conecte directo saltándolo. Por eso el firewall es la capa que garantiza que todo el tráfico pasa por el proxy.
- **Inspección de TLS (MITM)**: permitiría ver a dónde va el tráfico, pero es mucho más complejo y agrega riesgo. No hace falta: lo que importa es a qué dominios se puede llegar.

## Consecuencias

- **La garantía es real y verificable**: `bash contenedor/test-imagen.sh` levanta el contenedor y comprueba que GitHub se alcanza y que chatgpt.com, claude.ai, api.openai.com y google no.
- **Si las reglas no se pueden aplicar, el contenedor no arranca**: `allowlist.sh` verifica que la política quedó en DROP y el entrypoint corta si falla. Un contenedor sin control de red es peor que uno que no arranca.
- El puerto del puente es fijo (9300) porque es el que la allowlist permite; el puerto del host es libre.
- **El alumno no tiene salida propia**: aunque desactive las variables de proxy o configure git para no usarlo, el firewall lo bloquea.
- **Hay una caché de DNS**: resolver un dominio no permitido lo muestra el proxy, pero no hay salida.
- **El contenedor necesita `--cap-add=NET_ADMIN`** (para las reglas de iptables) y `--security-opt seccomp=unconfined` (para el sandbox de namespaces de Chrome). Se documenta en el [ADR-002](002_aislamiento_chamber.md).
- **Sin acceso a PyPI ni a ningún gestor de paquetes**: los ejercicios de Programación I deberían poder resolverse con la librería estándar de Python. Si el profesor necesita instalar dependencias, tiene que agregar el dominio a `squid.conf` de forma explícita antes del examen.
- **Las actualizaciones de Chrome y su telemetría quedan bloqueadas** (son dominios de Google que no están en la allowlist): es lo correcto, pero implica que la imagen hay que reconstruir de vez en cuando para actualizar el navegador.
