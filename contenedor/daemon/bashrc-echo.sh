# --- Echo Chamber: registro de comandos -------------------------------------
#
# El shell del alumno anota cada comando que ejecuta en un log que el daemon
# monitor sigue. Ver contenedor/daemon/comandos.py.
#
# No bloquea: se escribe en un archivo con O_APPEND, nunca en una FIFO.

if [[ -n "${ECHO_COMANDOS_LOG:-}" && -w "${ECHO_COMANDOS_LOG%/*}" ]]; then
    __echo_registrar_comando() {
        printf 'C\t%s\n' "$BASH_COMMAND" >> "${ECHO_COMANDOS_LOG}" 2>/dev/null
    }
    __echo_registrar_estado() {
        printf 'E\t%s\n' "$?" >> "${ECHO_COMANDOS_LOG}" 2>/dev/null
    }
    trap '__echo_registrar_comando' DEBUG
    if [[ -n "${PROMPT_COMMAND:-}" ]]; then
        PROMPT_COMMAND="__echo_registrar_estado;${PROMPT_COMMAND}"
    else
        PROMPT_COMMAND="__echo_registrar_estado"
    fi
fi
