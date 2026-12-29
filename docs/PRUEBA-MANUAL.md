# Prueba manual: el sistema completo

Esta es la guía para probar Echo Chamber contra un Echo Server real, con dos
máquinas: **el servidor en una PC (Linux o Windows) y el chamber en una laptop
con Windows**.

La idea es que el servidor escuche en la red local y el chamber se le conecte.
Todo lo demás (el contenedor del alumno, el daemon, el display) vive **dentro
de la laptop**: en la red del laboratorio el contenedor no es alcanzable.

```
   PC del profesor                         Laptop del alumno
  ┌──────────────────┐                   ┌────────────────────────────┐
  │  Echo Server     │◄───── ws:8720 ───►│  Echo Chamber (Electron)   │
  │  (panel + API)  │                   │      │                     │
  └──────────────────┘                   │      ▼                     │
                                           │  contenedor (Linux)       │
                                           │   ├─ code-server         │
                                           │   ├─ Chromium (GitHub)   │
                                           │   ├─ daemon monitor      │
                                           │   └─ display (VNC)       │
                                           └────────────────────────────┘
```

## 1. La PC del profesor (el server)

```bash
git clone https://github.com/nicobartok0/echo_server.git
cd echo_server
npm install
npm run dev          # abre el panel y escucha en el puerto 8720
```

Verificá que quedó escuchando en toda la red (no sólo en localhost):

```bash
ss -tlnp | grep 8720
```

Si el firewall de la PC lo bloquea, hay que permitir el puerto 8720 para la
red del laboratorio.

### Ojo con la dirección

El chamber tiene que apuntar a **la dirección de esta PC en la red de la
laptop**. Una PC con varias interfaces tiene una IP por red: si la laptop está
en otra subred (por ejemplo, detrás de un WDS-Bridging), la IP de la otra
red **no** es alcanzable.

```bash
ip -4 addr show | grep inet      # todas las IPs de la PC
```

Elegí la que está en la misma subred que la laptop.

El panel permite:

- **registrar alumnos** (el primero que se registra queda como Profesor);
- **crear un auspicio** (te da la key de sesión y el ruleset de endpoints);
- **ver las sesiones** en vivo, con el último hito de cada alumno.

## 2. La laptop del alumno (el chamber)

### 2.1 Docker

El chamber levanta un contenedor Linux: la laptop necesita **Docker Desktop con
WSL2** (o Docker Engine sobre WSL2).

```bash
docker version
```

### 2.2 La imagen del contenedor

La imagen **no va en el repo de Git** (son 3,4 GB de binarios: el repo es
para el código). Va en un **registry**, que es un paquete de la imagen: se
publica una vez y cada máquina la baja con un comando.

**Opción A: registry de GitHub (GHCR)** — la laptop necesita internet:

```bash
# en la PC del profesor (una sola vez)
cd echo_chamber
bash contenedor/publicar-imagen.sh
# publica ghcr.io/nicobartok0/echo-chamber:latest
# y deja el digest esperado anotado en src/imagen-esperada.ts (commitearlo)
```

> Para publicar en GHCR hace falta el permiso `write:packages`:
> `gh auth refresh -s write:packages`

```bash
# en la laptop
docker pull ghcr.io/nicobartok0/echo-chamber:latest
```

**Opción B: registry local en la PC del profesor** — la laptop **no** necesita
internet. La laptop ya llega a esta PC (por eso funciona la conexión
chamber ↔ server), así que puede bajar la imagen por ahí:

```bash
# en la PC del profesor
cd echo_chamber
bash contenedor/registry-local.sh --tag
# levanta un registry en el puerto 5000 y publica la imagen
```

```bash
# en la laptop
docker pull 192.168.10.47:5000/echo-chamber:latest
```

**Opción C: llevarla en un pendrive** (sin registry de por medio):

```bash
# en la PC del profesor
bash contenedor/build-image.sh --export     # deja release/echo-chamber-latest.tar
```

```bash
# en la laptop
docker load -i echo-chamber-latest.tar
docker images | grep echo-chamber    # tiene que aparecer
```

### La imagen se verifica

Antes de levantar el contenedor, el chamber compara el digest de la imagen local
con el que se construyó desde el repositorio. Si no coinciden, **no levanta el
contenedor** (una imagen editada rompería el monitoreo y la evidencia). Ver
`docs/specs/009_integridad_de_la_imagen.md`.

Para ver el estado de todo:

```bash
docker images | grep echo-chamber     # la imagen local
```

### 2.3 Dónde se configura la dirección del server

**Opción A: el archivo de configuración** (lo más simple y lo que no se
pierde entre terminales):

En la laptop, `%APPDATA%\echo-chamber\config.json`:

```json
{
  "servidor": "ws://192.168.10.47:8720"
}
```

**Opción B: la variable de entorno**, en la **misma** terminal desde la que se
lanza el chamber (se lee una sola vez, al arrancar el proceso):

```powershell
# PowerShell
$env:ECHO_SERVIDOR_URL="ws://192.168.10.47:8720"
npm run dev
```

```cmd
:: cmd.exe
set ECHO_SERVIDOR_URL=ws://192.168.10.47:8720
npm run dev
```

```bash
# bash (Linux o macOS)
export ECHO_SERVIDOR_URL=ws://192.168.10.47:8720
npm run dev
```

> Ojo con dos cosas: en PowerShell, `set` **no** define una variable de
> entorno (hay que usar `$env:`), y el nombre es `ECHO_SERVIDOR_URL` (en
> español, como el resto).

### 2.4 El chamber

```bash
git clone https://github.com/nicobartok0/echo_chamber.git
cd echo_chamber
npm install
npm run dev
```

### 2.5 El helper de Windows

Es un servicio que bloquea las combinaciones del sistema operativo (alt+tab,
alt+F4, ctrl+shift+esc, la tecla Windows) y avisa de los intentos. Se instala
**una vez**, en una consola de PowerShell **como administrador**:

```powershell
cd echo_chamber\helper-windows
.\instalar.ps1
```

> `ctrl + alt + del` no lo puede bloquear ninguna aplicación: es una "secure
> attention sequence" de Windows. Lo desactiva la política `DisableCAD` que
> aplica el instalador.

## 3. La prueba

1. En la PC del profesor: registrá al alumno (nombre, apellido, mail, contraseña).
2. Creá el auspicio y anotá la **key** (por ejemplo `EXAMEN-4F2A`).
3. En la laptop: abrí el chamber, aceptá el aviso de privacidad e ingresá con
   mail, contraseña y key.
4. El contenedor tiene que arrancar solo: se ve la pantalla de code-server.
5. El alumno:
   - en el navegador de GitHub: hace login, hace fork del repo del examen y
     genera un token de acceso personal;
   - en la terminal: `git clone` de **su fork**, edita, `git add`, `git commit`,
     `git push`;
   - escribe `sign "nombre-de-su-fork"`.
6. En la PC del profesor: la sesión aparece con el último hito y, al firmar, la
   entrega queda registrada.

## 4. Qué tiene que quedar

En la PC del profesor, en el reservorio (`%LOCALAPPDATA%\Echo\reservorio` en
Windows, `~/.local/share/echo/reservorio` en Linux):

```
<auspicio>/<APELLIDO_NOMBRE>/
├── sesion.json              con la firma
├── eventos.log              hitos, comandos y eventos
├── keylog.txt               lo que escribió
└── clipboard_snapshots.txt  lo que copió
```

## 5. Si algo falla

| Síntoma                              | Dónde mirar                                                                                                                                   |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| El chamber no conecta con el server  | la URL configurada (archivo o variable), el firewall de la PC, el puerto 8720. Desde la laptop: `Test-NetConnection 192.168.10.47 -Port 8720` |
| El contenedor no arranca             | `docker images` (¿está la imagen?), `docker ps -a`, y los logs del contenedor                                                                 |
| El alumno ve la pantalla en blanco   | que code-server responda: `curl http://127.0.0.1:8080/healthz` en la laptop                                                                   |
| No se registran las teclas           | el daemon: `docker exec <contenedor> cat /tmp/daemon.log`                                                                                     |
| El alumno no puede salir del entorno | el helper: `sc query EchoChamberHelper` (como admin)                                                                                          |
| GitHub no carga en el contenedor     | el proxy: `docker exec <contenedor> tail /var/log/squid/access.log`                                                                           |
