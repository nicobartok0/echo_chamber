# 1. Contexto y objetivos

La idea de la aplicación es crear un entorno autocontenido (chamber) del cual el alumno no pueda salir ni hacer "alt + tab". El chamber se ejecuta en las máquinas del laboratorio (Windows) y se materializa como un contenedor o una máquina virtual: el alumno trabaja dentro de ese entorno y nunca llega al sistema operativo real de la máquina.

Dentro del chamber el alumno tiene acceso a Visual Studio Code (code-server, con la extensión de Python instalada), a una terminal con comandos de Ubuntu, a un navegador de GitHub y a git por línea de comandos (CLI) para clonar el repositorio del examen, modificarlo y pushearlo.

El acceso a internet está restringido: desde el chamber sólo se permite salir a GitHub (para clonar y pushear). Cualquier otro destino, incluidas las herramientas de inteligencia artificial, está bloqueado.

# 2. Definiciones

Chamber: Entorno autocontenido (contenedor o máquina virtual) que corre en la máquina del laboratorio y se muestra en pantalla completa. Contiene terminal, editor, navegador de GitHub y git, con acceso externo limitado exclusivamente a GitHub e imposibilidad de utilizar alt + tab, cerrar clickeando en la cruz ni cerrar con alt + F4.

Navegador de GitHub: Navegador disponible dentro del chamber que sólo puede acceder a los dominios de GitHub. Es la vía por la que el alumno hace el fork del repositorio del examen, genera su token de acceso personal y resuelve su autenticación con GitHub.

Sesión: Periodo validado a través de una firma desde que el entorno se inicializa y el usuario ingresa sus credenciales hasta que termina, ya sea por debug_exit como por sign o por 20 minutos pasados del cierre de la aplicación.

Usuario: Persona registrada en el sistema previamente por correo institucional y contraseña. Puede tener dos roles: Alumno o Profesor.

Alumno: Usuario del sistema que va a rendir un examen.

Profesor: Usuario del sistema que puede probar cosas para testing.

Jerarquía de privilegios: El alumno opera dentro del chamber con un nivel de privilegios menor al de los procesos que monitorean la sesión y validan la entrega. El alumno no puede terminar ni alterar esos procesos.

# 3. Comportamiento esperado

El alumno abre Echo Chamber.

Antes de poder ingresar, se le muestra un aviso de privacidad indicando que la sesión va a ser monitoreada (teclas presionadas, portapapeles y pantalla). La aceptación del aviso queda registrada con timestamp.

El aviso de privacidad incluye, de forma explícita, que lo que el alumno escriba en la página de GitHub no se registra (SPEC 006).

La aplicación ocupa toda la pantalla, sin la posibilidad de cerrarla, excepto por un comando (se abre la chamber).

Dentro del chamber el alumno dispone de un navegador de GitHub, restringido a los dominios de GitHub, para hacer el fork del repositorio del examen y generar su token de acceso personal.

El alumno debe tener la posibilidad de abrir Visual Studio Code, de clonar el repositorio de github del examen, realizar cambios sobre el mismo y pushearlo. La clonación es manual, a cargo del alumno: el manejo de GitHub es parte de lo que se evalúa. Para ello debe tener acceso a los comandos de git para configurar su usuario y su token de acceso de github en el entorno, además de add, commit y push. Sólo se puede pushear hacia GitHub, y cada alumno entrega en su propio fork del repositorio del examen.

Al momento de implementar esta especificación, el alumno no tendrá forma de salir, por lo que las pruebas se harán con un usuario del tipo profesor, que pueda salir del programa utilizando el comando "debug_exit".

# 4. Casos borde

El alumno intenta salir con alt + F4: El programa muestra una advertencia de que salir del programa corromperá la firma. Si el alumno presiona alt + F4 de nuevo, el programa igual no se cierra e insiste. Si el alumno presiona "Aceptar" a la advertencia, debe escribir en un cuadro de dialogo "EXITPROGRAM" para que efectivamente se cierre la sesión.

El alumno utiliza alt + tab. La pantalla sigue siendo la del entorno virtual, pero se muestra una advertencia sobre que no se puede salir del entorno.

El alumno utiliza comandos "shutdown" o "exit": Misma situación que con alt + F4

El alumno intenta abrir el Administrador de tareas (ctrl + shift + esc), una consola del sistema (ctrl + alt + del) o cualquier otra vía de escape del sistema operativo (por ejemplo, la tecla Windows): el intento se bloquea, se le avisa y queda registrado como actividad sospechosa crítica.

El alumno intenta navegar a un sitio que no pertenece a GitHub: la navegación se bloquea, se le avisa y queda registrado como evento sospechoso.

# 5. Fuera del alcance

Monitoreo de acciones (SPEC 002)

Firma de validación (SPEC 003)

Manejo de sesiones (SPEC 004)
