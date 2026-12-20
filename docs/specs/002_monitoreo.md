# 1. Contexto y objetivos

El monitoreo tiene el objetivo de mostrarle al profesor de forma simple y directa qué hizo el alumno durante su sesión, haciendo énfasis en actividades sospechosas.

# 2. Definiciones

Sesión: Periodo validado a través de una firma desde que el entorno se inicializa y el usuario ingresa sus credenciales hasta que termina, ya sea por debug_exit como por sign o por 20 minutos pasados del cierre de la aplicación.

Usuario: Persona registrada en el sistema previamente por correo institucional y contraseña. Puede tener dos roles: Alumno o Profesor.

Alumno: Usuario del sistema que va a rendir un examen.

Servidor: Echo Server. Un módulo aparte que crea las sesiones en una red local, las administra y guarda los resultados de dichas sesiones.

Keylogger: Módulo que guarda todas las teclas presionadas por el usuario. Vive dentro del chamber, por lo que deja de capturar en el momento en que el chamber se cierra.

Eventos sospechosos: Eventos que pueden llamar la atención que el alumno haga en una sesión. Ejemplos: Alt + tab, Alt + shift + tab, tecla Windows, intentos de abrir una aplicación bloqueada, intentos de salir de la red permitida...

Actividad sospechosa crítica: Evento sospechoso que es digno de atención especial porque señala intención deliberada de romper el sistema. Quien cree y administre la sesión siempre debe ser alertado de dichas actividades. Ejemplos: alt + F4, ctrl + shift + esc, ctrl + alt + del, intentos de matar el proceso que monitorea, cierre forzado del chamber y posterior reconexión a la misma sesión.

Snapshot: Captura de contenidos en un momento dado.

# 3. Comportamiento esperado

Desde que el alumno comienza una sesión, el módulo de monitoreo comienza a auditar las acciones del alumno. Tiene un keylogger incorporado que envía al servidor que creó la sesión, en vivo y por lotes, en la carpeta correspondiente a ese alumno dentro del reservorio, cada tecla presionada.

Desde que se abre la sesión, el monitor registra a modo de LOG eventos importantes y sus tiempos. Por ejemplo, la apertura de la sesión, el clonado del repositorio, la creación de cada carpeta y archivo, los comandos que el alumno ejecuta en la terminal con su resultado, y marca las interacciones sospechosas.

El monitor también guarda snapshots del portapapeles del alumno cada vez que el alumno copia algo. Cada copia envía al servidor el contenido copiado y lo agrega al clipboard_snapshots.txt del alumno, separando cada snapshot del anterior con una línea horizontal.

Además, debe tener la capacidad de mostrarle en vivo al profesor la pantalla de todo lo que esté pasando en el chamber. El streaming se activa bajo demanda: sólo se transmite la pantalla de la sesión que el profesor elija mirar en ese momento.

El keylogger y los snapshots del portapapeles tienen una exclusión: lo que el alumno escribe en la página de GitHub no se registra nunca (SPEC 006).

# 4. Casos borde

Si un alumno decide salir de la sesión ignorando las advertencias y luego se vuelve a conectar nuevamente, el monitor lo tomará como la misma sesión y le adjudicará una flag de actividad sospechosa crítica.

Si un alumno intenta matar al proceso que se encarga de monitorear la sesión, no le dará permiso y el sistema lo marcará como una actividad sospechosa crítica.

# 5. Fuera del alcance

Firmas y validaciones de sesiones (SPEC 003)

Manejo de sesiones (SPEC 004)
