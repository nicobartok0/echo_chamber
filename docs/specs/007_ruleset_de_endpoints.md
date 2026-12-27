# 1. Contexto y objetivos

Hoy el chamber deja salir **sólo a GitHub** (SPEC 001, [ADR-005](../../docs/architecture/005_red_y_allowlist.md)). Hay exámenes donde el alumno tiene que desarrollar contra una API que provee el profesor: un servicio interno de la facultad, un mock de una API real, un servicio de datos para la práctica.

La allowlist no puede quedar fija en la imagen, porque depende de cada examen. Pero tampoco puede "abrirse un poco": el objetivo del chamber es que el alumno no use internet, agentes ni IA sin autorización.

Este spec define el **ruleset**: el conjunto de destinos que, además de GitHub, el alumno puede consultar durante una sesión, quién lo declara, cómo se aplica y cómo se audita.

# 2. Definiciones

Regla de acceso: Autorización para consultar un destino. Tiene:

- **host** (obligatorio): el nombre de dominio, por ejemplo `api.um.edu.ar`.
- **prefijo de camino** (opcional): acota la regla a un camino. Con `/v2/examen`, el alumno puede consultar ese camino y nada más de ese host.
- **prefijo de secreto** (opcional): texto que el daemon **redacta** en el keylog. Sirve para que el token de la API del ejercicio no quede registrado.
- **descripción** (opcional): texto libre para que el profesor se ubique.

Reglaset: El conjunto de reglas de acceso de una sesión. Se compone de las **reglas base** (GitHub, fijas en la imagen) más las **reglas declaradas** por el profesor para ese auspicio.

API del ejercicio: La API que el profesor provee y contra la que el alumno desarrolla.

Acceso: Una consulta del alumno a un destino habilitado por una regla declarada. Queda registrada.

# 3. Comportamiento esperado

## 3.1. El profesor declara las reglas

Al crear un auspicio, el profesor puede agregar reglas de acceso. El ruleset resultante se guarda con el auspicio.

Ejemplo: auspicio "Examen de APIs" con la regla `api.um.edu.ar`, prefijo de camino `/v2`, prefijo de secreto `um-`, descripción "API de ejercicios del curso".

## 3.2. El ruleset viaja al chamber

- El server manda el ruleset al chamber **al autenticar la sesión**, en el mensaje `autenticado`.
- Si el profesor cambia el ruleset con el examen en curso, el server manda un mensaje `reglaset` y el chamber lo aplica. Las reglas nuevas rigen desde ese momento; las anteriores siguen valiendo.

## 3.3. El chamber lo aplica

- El chamber aplica el ruleset **antes de levantar el contenedor**: el contenedor arranca con la configuración del proxy ya generada con las reglas declaradas.
- El filtro es **por nombre de host**, nunca por IP: se verificó que filtrar por IP no sirve, porque los CDNs comparten rangos (ver [ADR-005](../../docs/architecture/005_red_y_allowlist.md)).
- Cuando una regla trae prefijo de camino, el proxy también filtra por camino.
- Las reglas base de GitHub **no se tocan**: el ruleset agrega, nunca reemplaza.

## 3.4. El chamber lo registra

- Cada acceso a un destino habilitado por una regla declarada queda registrado con host, camino y momento. El profesor lo ve en el panel, junto a los hitos de la sesión.
- Los accesos a GitHub no se reportan uno por uno: el keylog ya los cubre.
- Un acceso a un destino **no habilitado** se reporta como evento sospechoso `salida_red_bloqueada`, igual que hoy.

## 3.5. El alumno está informado

- El aviso de privacidad del login dice qué destinos están permitidos en esta sesión, sin enumerar las reglas: "sólo podés consultar GitHub y los servicios que el profesor habilitó para este examen".
- Si en algún momento se habilita una regla nueva con el examen en curso, el chamber avisa al alumno.

# 4. Casos borde

La API del profesor está en la LAN y no en internet: el proxy resuelve el nombre y sale a la LAN. El firewall permite la salida del proxy (por uid) pero el proxy filtra por host, así que **no se abre la LAN entera**.

La API comparte CDN con GitHub: es irrelevante, porque el filtro es por nombre de host.

El alumno consulta un camino fuera del prefijo permitido: el proxy lo bloquea y queda registrado como `salida_red_bloqueada`.

La API pide un token: si la regla declara un prefijo de secreto, el daemon lo redacta en el keylog. Si no lo declara, el token queda registrado como cualquier otra tecla.

El ruleset queda vacío: el comportamiento es el de siempre, sólo GitHub.

El profesor agrega una regla con el examen en curso: el server manda `reglaset`, el chamber lo aplica y el proxy recarga. A partir de ese momento, la regla nueva rige.

La API tiene un certificado que el contenedor no confía: el navegador avisa. El profesor tiene que documentar cómo habilitarlo, o usar http.

El alumno usa la API desde la terminal en vez del navegador: permitido, y queda registrado como acceso.

# 5. Fuera del alcance

La implementación de la API del ejercicio: la provee el profesor, fuera del chamber.

Autenticación de la API del ejercicio: la resuelve el alumno con las credenciales que le dé el profesor, dentro de las reglas de privacidad de esta spec.

El registro de los accesos en el panel del server y su exportación.
