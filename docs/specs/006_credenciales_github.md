# 1. Contexto y objetivos

El alumno se autentica en GitHub **dentro** del chamber: hace el fork del repositorio del examen y genera su token de acceso personal. Eso implica escribir credenciales en la página de GitHub.

El keylogger del chamber registra todo lo que el alumno escribe. Si capturara también lo que se escribe en la página de GitHub, la contraseña de la cuenta y el token de acceso personal del alumno quedarían guardados en el keylog, en los snapshots del portapapeles y en la evidencia de la sesión.

Este spec establece dos cosas:

1. **El chamber nunca captura credenciales de GitHub.** Es una garantía de privacidad, no un detalle de implementación.
2. **El alumno tiene que poder confiar en esa garantía**, así que la aplicación se lo informa de forma explícita, antes de empezar y en el momento en que importa.

# 2. Definiciones

Ventana del navegador: La ventana del Chromium embebido en el chamber. Es la única por la que el alumno puede llegar a github.com.

Foco del navegador: Estado en el que la ventana del navegador es la que tiene el foco, es decir, el alumno está escribiendo en la página de GitHub.

Secreto: Cualquier valor que sirva para autenticarse en GitHub: token de acceso personal (PAT), contraseña de la cuenta, o token de refresco.

Exclusión de foco: Regla del monitor por la cual, mientras la ventana del navegador tiene el foco, no se registra ninguna tecla, no se agrega ningún snapshot del portapapeles y no se transmite la pantalla.

Prefijos de token: Los prefijos que usa GitHub para sus tokens: `ghp_`, `github_pat_`, `gho_`, `ghu_`, `ghs_`, `ghr_`. Cualquier texto que los contenga se considera un secreto.

Prompt de secreto: Una línea que el terminal muestra pidiendo una contraseña, por ejemplo `Password for 'https://github.com':`.

# 3. Comportamiento esperado

## 3.1. La exclusión de foco

Mientras la ventana del navegador tiene el foco:

- el keylogger **no registra ninguna tecla**;
- el monitor **no agrega ningún snapshot** del portapapeles;
- el chamber **no transmite frames** de pantalla al profesor.

En el momento en que el foco vuelve a la terminal o al editor, el monitoreo se reanuda normalmente. La exclusión no deja huecos: es todo o nada mientras el navegador tiene el foco.

## 3.2. Dónde se conoce el foco

El keylogger y el watcher del portapapeles viven **dentro del contenedor**, en el nivel del servidor X, que es el único lugar donde se sabe qué ventana tiene el foco. El helper de Windows sigue interceptando y bloqueando las combinaciones del sistema operativo, pero **no registra teclas**: un hook de bajo nivel de Windows no puede saber a qué ventana va cada tecla.

## 3.3. Redacción de secretos fuera del navegador

Fuera del navegador el keylogger registra todo, con dos excepciones:

- **Se redacta cualquier texto que contenga un prefijo de token de GitHub.** En el keylog queda `[REDACTADO]`.
- **No se registra la respuesta a un prompt de secreto.** El daemon detecta el prompt (por ejemplo `Password for 'https://github.com':`) y descarta la entrada que sigue.

Las dos reglas son independientes de la exclusión de foco: el terminal es justamente donde el alumno configura sus credenciales de GitHub, y ahí la exclusión no aplica.

## 3.4. Lo que el alumno ve

- El **aviso de privacidad** previo al login dice, de forma explícita, que el contenido escrito en la página de GitHub no se registra.
- Cuando el alumno entra en el navegador, el chamber le muestra un aviso: _"Estás en GitHub: no estamos registrando lo que escribís. Tu contraseña y tu token de acceso personal no quedan en la evidencia de la sesión."_
- El aviso se muestra una vez por cada entrada al navegador, no en cada tecla.

## 3.5. Lo que el profesor ve

- Cuando la pantalla de una sesión está pausada porque el alumno está en el navegador, el panel lo indica: _"Pantalla en pausa: el alumno está en GitHub"_. El profesor sabe que no está viendo la pantalla, y por qué.

# 4. Casos borde

El alumno copia el token desde la página de GitHub y lo pega en la terminal: la copia no genera snapshot (exclusión de foco) y el pegado llega al keylog como texto, que se redacta por prefijo de token.

El alumno se autentica en la terminal con `git credential approve`: la contraseña que escribe no se registra.

El alumno abre el navegador y escribe en la barra de direcciones: no se registra nada, porque todo el navegador está excluido.

El alumno deja el navegador abierto pero sigue trabajando en el editor o en la terminal: el monitoreo funciona con normalidad, porque la exclusión depende del foco y no de que la ventana esté abierta.

El alumno usa una aplicación de escritorio de GitHub en lugar del navegador: no existe esa aplicación dentro del chamber.

El token del alumno aparece en un archivo del workspace (por ejemplo, en un `.env`): el keylog lo redacta, pero el archivo en sí sigue en el workspace del alumno y es visible para el profesor a través de los eventos de archivo. La exclusión protege el keylog y el portapapeles, no el contenido del workspace.

# 5. Fuera del alcance

Firma de validación (SPEC 003)

Manejo de sesiones (SPEC 004)

Control de la red y de los dominios permitidos (SPEC 001)
