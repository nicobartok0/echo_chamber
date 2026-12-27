"""
Prueba del flujo de firma.

El alumno ejecuta `sign <repositorio>` en la terminal:
  1. el comando deja la peticion y espera,
  2. el daemon se la pasa al chamber,
  3. el chamber responde,
  4. el daemon escribe la respuesta y la terminal la muestra.

    DISPLAY=:1 python3 test_sign.py
"""
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from ayuda import Cliente, arrancar_daemon, detener  # noqa: E402

PUERTO = 9314


def main() -> int:
    daemon = arrancar_daemon(PUERTO)
    time.sleep(2)
    cliente = Cliente(PUERTO)
    errores = []
    try:
        print('── el alumno ejecuta sign "examen" ──')
        proceso = subprocess.Popen(
            ['su', 'alumno', '-c', 'sign examen'],
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )

        # El daemon pide la firma al chamber.
        peticion = None
        limite = time.time() + 15
        while time.time() < limite:
            recibidos = cliente.esperar(timeout=2)
            for mensaje in recibidos:
                if mensaje.get('tipo') == 'peticion_firma':
                    peticion = mensaje['payload']
                    break
            if peticion:
                break

        if not peticion:
            errores.append('el daemon no pidio la firma')
        else:
            print(f'   peticion: {peticion}')

            # El chamber responde que la entrega no es valida.
            cliente.enviar(
                {
                    'tipo': 'respuesta_firma',
                    'sesion_id': 'ses_test',
                    'mail': 'ana@alumnos.um.edu.ar',
                    'timestamp': '2026-04-23T14:20:00Z',
                    'payload': {
                        'id': peticion['id'],
                        'repositorio': peticion['repositorio'],
                        'validado': False,
                        'motivo': 'Todavia no hay ningun push exitoso.',
                    },
                }
            )

            salida = proceso.communicate(timeout=15)[0]
            print(f'   la terminal dice: {salida.strip()}')

            if 'No se pudo firmar' not in salida:
                errores.append(f'la terminal no mostro el motivo: {salida!r}')
            if 'Todavia no hay ningun push exitoso' not in salida:
                errores.append('la terminal no mostro el motivo de la respuesta')
    finally:
        cliente.cerrar()
        detener(daemon)

    print()
    if errores:
        print('FALLAS:')
        for e in errores:
            print(f'  - {e}')
        return 1

    print('OK: el comando sign pide la firma, espera y muestra la respuesta')
    return 0


if __name__ == '__main__':
    sys.exit(main())
