# ADR-009: Distribución e instalación en el laboratorio

- **Estado**: Aceptada
- **Fecha**: 2026-12-19
- **Módulo principal**: echo_chamber
- **Specs relacionadas**: `001_encapsulamiento_de_entorno` (chamber)

## Contexto

El examen se rinde en ~30 máquinas Windows del laboratorio. El profesor tiene que dejar esas máquinas listas **antes** del examen, en un tiempo razonable, y el alumno no debe poder romper la instalación ni el chamber.

Restricciones que vienen del dominio:

- El laboratorio puede no tener salida a internet en el momento de preparar las máquinas.
- El chamber necesita conocer la dirección del Echo Server (la key de auspicio la entrega el profesor, pero la dirección del servidor hay que configurarla o descubrirla).
- Instalar Docker Desktop en 30 máquinas es trabajo, pero se puede automatizar.

## Decisión

**Tres artefactos de distribución, instalables en bloque:**

1. **Instalador del chamber**: app Electron empaquetada con `electron-builder` (NSIS para Windows), con la app configurada para apuntar al Echo Server. Se instala una vez por máquina, con privilegios de administrador, a cargo del profesor.
2. **Imagen del contenedor** (Dockerfile): Ubuntu + code-server + extensión de Python + terminal + git + Chromium + daemon monitor + usuario alumno + reglas de firewall. Se construye **una sola vez** y se distribuye:
   - cargándola desde un **registry local** servido por el propio Echo Server (recomendado: el laboratorio no depende de internet), o
   - como un archivo `.tar` que se lleva en un pendrive y se carga en cada máquina.
3. **Script de instalación por máquina** (PowerShell): instala el chamber, carga la imagen, verifica prerrequisitos y deja el chamber apuntando al server.

**Configuración de la dirección del servidor:** el chamber se configura con la dirección del Echo Server (IP o nombre de host + puerto), que el profesor conoce; se deja en un archivo de configuración del chamber, editable en la instalación. El clave de auspicio **no** se preconfigura: la entrega el profesor en cada examen.

**Verificación posterior a la instalación:** un comando de chequeo (`echo-chamber doctor`) que verifica: contenedor disponible, imagen cargada, conectividad con el server, permisos y regla de firewall activa.

## Alternativas consideradas

- **Imagen de disco completa por máquina**: cada equipo recibe un `.wim`/VHD con todo listo. Es simple de clonar y muy rápido de desplegar, pero implica administrar imágenes de varios GB y se desactualiza con cada cambio.
- **Instalar todo desde internet en cada máquina**: depende de la red del laboratorio en el momento del deploy, y es lento.
- **Que el chamber descubra el server por broadcast en la LAN**: Tolera cambiar de IP, pero expone el servicio a cualquier equipo de la red y agrega complejidad. Se descarta; la dirección se configura.

## Consecuencias

- La preparación del laboratorio se hace **una vez por semestre** (o por versión), y por tanto hay que invertir en que el script sea idempotente y que el chequeo (`doctor`) sea claro para el profesor.
- La imagen del contenedor pesa del orden de 1–2 GB: el registry local o el pendrive resuelven el problema de la red.
- Instalar Docker Desktop en 30 máquinas requiere que el laboratorio lo permita (licencia: Docker Desktop es gratuito para educación y organizaciones pequeñas). Si el laboratorio no lo permite, hay que volver a la alternativa de VM (ver [ADR-002](002_aislamiento_chamber.md)).
- El instalador del chamber requiere admin una vez; después el alumno corre con un usuario estándar.
- La configuración de la IP del server es manual por máquina: si la red del laboratorio cambia de rango, hay que re-configurar. Se deja documentado en la guía del profesor.
