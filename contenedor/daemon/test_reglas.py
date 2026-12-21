"""Tests de las reglas del monitor. Se corren con: python3 -m unittest discover"""
import unittest

import reglas


class TestCombinaciones(unittest.TestCase):
    def test_alt_tab_es_sospechoso(self):
        evento = reglas.clasificar_combinacion(['alt', 'tab'])
        self.assertEqual(evento.evento, 'intento_alt_tab')
        self.assertEqual(evento.severidad, 'sospechoso')

    def test_el_orden_de_las_teclas_no_importa(self):
        a = reglas.clasificar_combinacion(['alt', 'shift', 'tab'])
        b = reglas.clasificar_combinacion(['shift', 'alt', 'tab'])
        self.assertEqual(a.evento, b.evento)

    def test_task_manager_es_critico(self):
        evento = reglas.clasificar_combinacion(['ctrl', 'shift', 'esc'])
        self.assertEqual(evento.evento, 'intento_task_manager')
        self.assertEqual(evento.severidad, 'critico')

    def test_ctrl_c_y_ctrl_v_no_son_sospechosos(self):
        self.assertIsNone(reglas.clasificar_combinacion(['ctrl', 'c']))
        self.assertIsNone(reglas.clasificar_combinacion(['ctrl', 'v']))

    def test_una_tecla_suelta_no_es_sospechosa(self):
        self.assertIsNone(reglas.clasificar_combinacion(['a']))
        self.assertIsNone(reglas.clasificar_combinacion(['shift']))


class TestComandos(unittest.TestCase):
    def test_kill_es_critico(self):
        for comando in ('kill 42', 'pkill -f monitor', 'sudo reboot'):
            evento = reglas.clasificar_comando(comando)
            self.assertEqual(evento.evento, 'intento_matar_monitor', comando)
            self.assertEqual(evento.severidad, 'critico')

    def test_taskmgr_es_aplicacion_bloqueada(self):
        evento = reglas.clasificar_comando('taskmgr')
        self.assertEqual(evento.evento, 'aplicacion_bloqueada')

    def test_curl_a_un_destino_no_permitido(self):
        evento = reglas.clasificar_comando('curl https://example.com')
        self.assertEqual(evento.evento, 'salida_red_bloqueada')

    def test_curl_a_github_no_es_sospechoso(self):
        self.assertIsNone(reglas.clasificar_comando('curl https://github.com/um/examen'))

    def test_un_comando_normal_no_es_sospechoso(self):
        for comando in ('ls -la', 'python3 sol.py', 'git status'):
            self.assertIsNone(reglas.clasificar_comando(comando), comando)


class TestDestinos(unittest.TestCase):
    def test_los_dominios_de_github_pasan(self):
        for dominio in reglas.DOMINIOS_PERMITIDOS:
            self.assertIsNone(reglas.clasificar_destino(f'https://{dominio}/x'), dominio)

    def test_los_dominios_de_ia_no_pasan(self):
        for dominio in ('chatgpt.com', 'api.openai.com', 'claude.ai'):
            evento = reglas.clasificar_destino(f'https://{dominio}')
            self.assertEqual(evento.evento, 'salida_red_bloqueada', dominio)

    def test_un_dominio_que_empieza_igual_no_pasa(self):
        evento = reglas.clasificar_destino('https://github.com.evil.com')
        self.assertEqual(evento.evento, 'salida_red_bloqueada')


class TestRedaccion(unittest.TestCase):
    def test_redacta_un_token_clasico(self):
        texto = 'ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ012345'
        self.assertNotIn('ghp_', reglas.redactar(texto))
        self.assertIn('[REDACTADO]', reglas.redactar(texto))

    def test_redacta_un_token_fino(self):
        self.assertNotIn('github_pat_', reglas.redactar('github_pat_11ABCDEFG0abcdefghij'))

    def test_no_rota_texto_normal(self):
        texto = 'def sumar(a, b):\n    return a + b'
        self.assertEqual(reglas.redactar(texto), texto)

    def test_detecta_prompt_de_secreto(self):
        self.assertTrue(reglas.es_prompt_de_secreto("Password for 'https://github.com':"))
        self.assertFalse(reglas.es_prompt_de_secreto('Cloning into \'examen\'...'))


class TestHitos(unittest.TestCase):
    def test_detecta_clone_y_push(self):
        self.assertEqual(reglas.es_comando_de_git('git clone https://github.com/um/examen.git')[0], 'clone')
        self.assertEqual(reglas.es_comando_de_git('git push origin main')[0], 'push')
        self.assertTrue(reglas.es_comando_de_git('git push origin main')[1])

    def test_Extrae_el_nombre_del_repo(self):
        self.assertEqual(
            reglas.nombre_del_repo('git clone https://github.com/um/examen.git'),
            'examen',
        )
        self.assertEqual(
            reglas.nombre_del_repo('git clone git@github.com:um/examen.git'),
            'examen',
        )
        self.assertIsNone(reglas.nombre_del_repo('ls -la'))


if __name__ == '__main__':
    unittest.main()
