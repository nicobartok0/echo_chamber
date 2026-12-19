# 1. Contexto y objetivos

Para que un repositorio sea validado, debe generarse una firma. La firma significa "La sesión se concretó correctamente, de principio a fin, sin interrupciones, sin salirse de la sesión, sin cambiar de ventana, realizando solo las acciones permitidas y el repositorio en el que se trabajó fue pusheado con éxito". La firma no es necesariamente un hash: es el resultado de la validación de la sesión (por ejemplo, un booleano "Validado" más los datos de la entrega).

Para que esto ocurra, el alumno debe terminar la sesión utilizando el comando: sign "nombre_del_repositorio", el cual enviará al echo server la validación para que quede su constancia.

# 2. Definiciones

Hitos: Acciones típicas de una sesión que vale la pena señalar para ser visto en el momento y a la vez que quede constancia en el log. El catálogo de hitos es compartido y vive en /shared/eventos.md.

Firma: Resultado de validar la sesión. La sesión es válida si finalizó correctamente: sin interrupciones, sin intentos de salida, con push exitoso y con el push correspondiente al repositorio firmado.

Validador: Módulo del chamber que decide si la sesión es válida o no. Vive dentro del chamber con mayor jerarquía de privilegios que el alumno.

Echo Server: Módulo aparte encargado de comenzar las sesiones y monitorear lo que hagan los alumnos en ellas.

# 3. Comportamiento esperado

Al iniciar una sesión:
Por la positiva, el validador registra distintos hitos. El primer hito es "Sesión abierta", el segundo hito es "Repositorio (nombre del repositorio) clonado", y el último hito es "Repositorio pusheado". Todos ellos serán enviados tanto al monitoreo para que los guarde en el log como al servidor que maneja la sesión para que se muestre en el manejador de sesiones.

Por la negativa, el validador registra interrupciones en la conexión. Si un alumno se sale de la sesión y luego vuelve a entrar, puede pushear lo que quiera, pero la entrega no será validada: el validador firmará la sesión como no válida.

El alumno sólo puede firmar si hubo un push exitoso del repositorio que está firmando. Sin push previo, el comando sign no firma y informa el motivo.

La firma cierra la sesión: una vez firmado, el alumno no puede seguir trabajando ni volver a firmar.

# 4. Casos borde

El alumno intenta firmar y se queda sin internet: Un mensaje le dice al alumno que no tiene internet e intente nuevamente cuando vuelva la conexión y que le muestre al profesor este mensaje. Al hacer este sign, se creará un dump local con el contenido del monitoreo y un clipboard_snapshot.txt para que el profesor mire. Ese dump es evidencia para la revisión manual posterior, no una vía de validación del sistema: Echo no valida manualmente entregas.

El alumno clona más de un repositorio: El hito llevará el nombre del último repositorio clonado.

# 5. Fuera del alcance

Manejo de sesiones (SPEC 004)

Manejo de chambers (SPEC 001)

Monitoreo (SPEC 002)
