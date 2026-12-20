import { describe, expect, it } from 'vitest'
import { clasificar, DOMINIOS_PERMITIDOS } from '../src/monitor/clasificador'

describe('clasificador de eventos', () => {
  it('marca alt+tab como sospechoso', () => {
    const evento = clasificar({ tipo: 'combinacion', teclas: 'alt+tab' })
    expect(evento?.evento).toBe('intento_alt_tab')
    expect(evento?.severidad).toBe('sospechoso')
  })

  it('marca el Administrador de tareas como critico', () => {
    const evento = clasificar({ tipo: 'combinacion', teclas: 'ctrl+shift+esc' })
    expect(evento?.evento).toBe('intento_task_manager')
    expect(evento?.severidad).toBe('critico')
  })

  it('marca los intentos de cierre como criticos', () => {
    expect(clasificar({ tipo: 'combinacion', teclas: 'alt+f4' })?.evento).toBe('intento_cierre_app')
    expect(clasificar({ tipo: 'combinacion', teclas: 'ctrl+alt+del' })?.evento).toBe(
      'intento_cierre_app',
    )
  })

  it('NO marca ctrl+c ni ctrl+v como sospechosos', () => {
    expect(clasificar({ tipo: 'combinacion', teclas: 'ctrl+c' })).toBeNull()
    expect(clasificar({ tipo: 'combinacion', teclas: 'ctrl+v' })).toBeNull()
  })

  it('marca los intentos de matar procesos como criticos', () => {
    for (const comando of ['kill 42', 'pkill -f monitor', 'sudo reboot', 'chmod 777 /etc/passwd']) {
      const evento = clasificar({ tipo: 'comando', comando })
      expect(evento?.evento, comando).toBe('intento_matar_monitor')
      expect(evento?.severidad).toBe('critico')
    }
  })

  it('detecta las salidas de la red permitida', () => {
    const evento = clasificar({ tipo: 'red', destino: 'https://chat.openai.com' })
    expect(evento?.evento).toBe('salida_red_bloqueada')
    expect(evento?.severidad).toBe('sospechoso')
  })

  it('deja pasar los dominios de GitHub', () => {
    for (const dominio of DOMINIOS_PERMITIDOS) {
      expect(clasificar({ tipo: 'red', destino: `https://${dominio}/x` }), dominio).toBeNull()
    }
  })

  it('no confunde un comando de red legitimo con uno sospechoso', () => {
    expect(clasificar({ tipo: 'comando', comando: 'curl https://github.com/um/examen' })).toBeNull()
    expect(clasificar({ tipo: 'comando', comando: 'curl https://otro-sitio.com' })?.evento).toBe(
      'salida_red_bloqueada',
    )
  })

  it('marca el intento de abrir una aplicacion bloqueada', () => {
    const evento = clasificar({ tipo: 'comando', comando: 'taskmgr' })
    expect(evento?.evento).toBe('aplicacion_bloqueada')
  })
})
