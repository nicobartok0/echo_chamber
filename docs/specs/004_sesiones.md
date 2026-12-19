# 1. Contexto y objetivos

La sesión es el período desde que el alumno entra con sus credenciales y con su key de sesión creado por un módulo aparte "Echo Server" hasta que firma o hasta que pasan 20 minutos de cerrado el chamber.

# 2. Definiciones

Sesión: Periodo validado a través de una firma desde que el entorno se inicializa y el usuario ingresa sus credenciales hasta que termina, ya sea por debug_exit como por sign o por 20 minutos pasados del cierre de la aplicación.

Auspicio de sesión: Proceso en el cual el Echo Server permite que varias sesiones de alumnos distintos se conecten al mismo tiempo y tengan la posibilidad de ser validadas.

Ventana de gracia: Los 20 minutos que se cuentan desde el cierre del chamber durante los cuales el alumno puede reabrir la aplicación y reingresar a la misma sesión.

# 3. Comportamiento esperado

El usuario ingresa un correo electrónico (mail institucional que será registrado al principio de año) con una contraseña y una key de sesión proveída por el profesor (quien utiliza el Echo Server). La contraseña y mail se contrastan con el correo guardado en la base del Echo Server que está auspiciando la sesión, al igual que la key de sesión.

Si se cierra la aplicación por insistencia del usuario, la sesión guarda el estado en el que dejó el chamber por 20 minutos. La ventana es rodante: los 20 minutos se cuentan desde el último cierre, de modo que si el alumno vuelve a entrar y a salir, tiene otros 20 minutos. Durante esa ventana, el alumno que reabre el chamber vuelve a entrar a la misma sesión: no se crea una sesión nueva. Como el keylogger vive dentro del chamber, deja de capturar en el momento del cierre, de modo que el tramo sin chamber no queda registrado.

Terminado ese tiempo, el alumno ya no puede reconectarse a la sesión: el login es rechazado y el chamber no lo deja entrar. Aunque la sesión sea inválida, se guardarán de todas formas el resultado del keylogger y del monitor, así como el clipboard_snapshots.txt

# 4. Casos borde

# 5. Fuera del alcance

Registro de usuarios (SPEC 005)

Creación de sesiones (Responsabilidad del Echo Server)
