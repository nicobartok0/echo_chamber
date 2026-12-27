# Imagen del contenedor de trabajo del Echo Chamber.
#
# Es el entorno donde trabaja el alumno: todo lo que toca pasa por acá.
# Ver docs/architecture/002_aislamiento_chamber.md y 003_entorno_de_trabajo.md.
#
# Build:  bash contenedor/build-image.sh
# Test:   bash contenedor/test-imagen.sh

FROM ubuntu:24.04

ARG DEBIAN_FRONTEND=noninteractive
ARG CODE_SERVER_VERSION=4.151.0
ARG PYTHON_VERSION=3.12

ENV LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    DISPLAY=:1 \
    CODE_SERVER_DIR=/opt/code-server \
    HOME_ALUMNO=/home/alumno

# ---------------------------------------------------------------------------
# Paquetes base
# ---------------------------------------------------------------------------
RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates \
        curl \
        wget \
        git \
        openssh-client \
        less \
        nano \
        vim-tiny \
        procps \
        psmisc \
        iproute2 \
        iputils-ping \
        dnsutils \
        net-tools \
        x11-utils \
        xdg-utils \
        dbus-x11 \
        fonts-dejavu-core \
        fonts-liberation \
        locales \
    && rm -rf /var/lib/apt/lists/*

# ---------------------------------------------------------------------------
# Python (el curso es Programación I: el alumno programa en Python)
# ---------------------------------------------------------------------------
RUN apt-get update && apt-get install -y --no-install-recommends \
        python3 \
        python3-pip \
        python3-venv \
        python3-dev \
        python3-xlib \
        build-essential \
    && rm -rf /var/lib/apt/lists/*

# ---------------------------------------------------------------------------
# Display virtual + servidor VNC + window manager + cliente noVNC
#
# El display virtual es la "pantalla" del alumno: todo lo que ve y hace
# ocurre acá adentro, y es lo que se transmite al profesor (ADR-007).
# ---------------------------------------------------------------------------
RUN apt-get update && apt-get install -y --no-install-recommends \
        tigervnc-standalone-server \
        tigervnc-common \
        novnc \
        websockify \
        openbox \
        xterm \
        squid \
        iptables \
        x11-xserver-utils \
        xinput \
        libc-bin \
    && rm -rf /var/lib/apt/lists/*

# ---------------------------------------------------------------------------
# Google Chrome (el navegador restringido a GitHub)
#
# El chromium de Ubuntu 24.04 es un snap wrapper y no funciona en un
# contenedor, asi que usamos el .deb de Google.
# ---------------------------------------------------------------------------
RUN wget -q -O /tmp/chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb \
    && apt-get update && apt-get install -y --no-install-recommends /tmp/chrome.deb \
    && rm -f /tmp/chrome.deb \
    && rm -rf /var/lib/apt/lists/* \
    # El sandbox de Chrome necesita el helper SUID de root: con esto no hace
    # falta --no-sandbox (que además le muestra un banner al alumno).
    && chown root:root /opt/google/chrome/chrome-sandbox \
    && chmod 4755 /opt/google/chrome/chrome-sandbox

# ---------------------------------------------------------------------------
# code-server (Visual Studio Code en el navegador)
# ---------------------------------------------------------------------------
RUN wget -q -O /tmp/code-server.tar.gz \
        "https://github.com/coder/code-server/releases/download/v${CODE_SERVER_VERSION}/code-server-${CODE_SERVER_VERSION}-linux-amd64.tar.gz" \
    && mkdir -p /opt \
    && tar -xzf /tmp/code-server.tar.gz -C /opt \
    && mv "/opt/code-server-${CODE_SERVER_VERSION}-linux-amd64" /opt/code-server \
    && rm -f /tmp/code-server.tar.gz \
    && ln -s /opt/code-server/bin/code-server /usr/local/bin/code-server \
    && code-server --version

# ---------------------------------------------------------------------------
# Usuario del alumno
#
# Sin sudo, sin grupos privilegiados: no puede tocar el host, el daemon ni
# las reglas de red (ADR-006).
# ---------------------------------------------------------------------------
RUN userdel -r ubuntu 2>/dev/null || true \
    && useradd --create-home --home-dir /home/alumno --shell /bin/bash --uid 1000 alumno \
    && mkdir -p /home/alumno/workspace \
    && mkdir -p /home/alumno/.local/share/code-server/extensions \
    && chown -R alumno:alumno /home/alumno

# ---------------------------------------------------------------------------
# Extensiones de code-server preinstaladas
#
# El laboratorio no tiene internet: las extensiones se cocinan en la imagen.
# La de Python es la que necesita el alumno (ADR-003).
# ---------------------------------------------------------------------------
RUN code-server --install-extension ms-python.python \
        --extensions-dir /home/alumno/.local/share/code-server/extensions \
        --user-data-dir /home/alumno/.local/share/code-server \
    && chown -R alumno:alumno /home/alumno/.local/share/code-server \
    && ls /home/alumno/.local/share/code-server/extensions

# ---------------------------------------------------------------------------
# Usuario del proxy
#
# El proxy (squid) corre como este usuario y es el UNICO proceso del
# contenedor que puede salir a internet. El firewall deja salir solo a este
# uid, asi que el alumno no tiene salida propia (ADR-005).
# ---------------------------------------------------------------------------
RUN id -u proxy >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin proxy \
    && mkdir -p /var/spool/squid /var/log/squid \
    && chown -R proxy:proxy /var/spool/squid /var/log/squid

COPY contenedor/squid.conf /etc/squid/squid.conf

# Politicas de Chrome gestionadas: sin sincronizacion, sin gestor de
# contrasenas, sin telemetria y sin extensiones. Asi la contrasena del alumno
# no queda guardada en el perfil del navegador.
COPY contenedor/chrome-policy.json /etc/opt/chrome/policies/managed/echo-chamber.json

# ---------------------------------------------------------------------------
# Daemon monitor
#
# Corre como root dentro del contenedor y es el unico proceso que observa al
# alumno. El shell del alumno anota cada comando en un log que el daemon
# sigue. Ver contenedor/daemon/README.md.
# ---------------------------------------------------------------------------
COPY contenedor/daemon/ /opt/echo-daemon/
RUN cat /opt/echo-daemon/bashrc-echo.sh >> /home/alumno/.bashrc \
    && chown alumno:alumno /home/alumno/.bashrc

# ---------------------------------------------------------------------------
# Utilidades del contenedor
# ---------------------------------------------------------------------------
COPY contenedor/entrypoint.sh /usr/local/bin/entrypoint.sh
COPY contenedor/allowlist.sh /usr/local/bin/allowlist.sh
COPY contenedor/sign /usr/local/bin/sign
RUN chmod +x /usr/local/bin/entrypoint.sh /usr/local/bin/allowlist.sh /usr/local/bin/sign

WORKDIR /home/alumno/workspace

EXPOSE 5901 6080 8080

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
