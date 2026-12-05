import importlib
import unittest
from datetime import datetime
from unittest.mock import patch

import database


class ClientUpdateCursor:
    def __init__(self):
        self.calls = []
        self.query = ""
        self.params = None

    def execute(self, query, params=None):
        self.query = str(query)
        self.params = params
        self.calls.append((self.query, params))

    def fetchone(self):
        return (7,)

    def fetchall(self):
        return []


class ClientUpdateConnection:
    def __init__(self):
        self.cursor_instance = ClientUpdateCursor()
        self.committed = False

    def cursor(self):
        return self.cursor_instance

    def commit(self):
        self.committed = True

    def rollback(self):
        pass

    def close(self):
        pass


def load_app_module():
    startup_connection = ClientUpdateConnection()
    with (
        patch.object(database, "inicializar_base"),
        patch.object(database, "conectar", return_value=startup_connection),
    ):
        return importlib.import_module("app")


app_module = load_app_module()


class ClientRegistrationDateTest(unittest.TestCase):
    def setUp(self):
        app_module.app.config.update(TESTING=True)
        app_module.DB_DISPONIBLE = True
        self.client = app_module.app.test_client()
        self.connection = ClientUpdateConnection()
        with self.client.session_transaction() as session:
            session["usuario_id"] = 17

    def test_registration_date_is_stored_at_noon_of_the_selected_day(self):
        with patch.object(app_module, "conectar", return_value=self.connection):
            response = self.client.put(
                "/api/clientes/7",
                json={"fecha_registro": "2026-11-22"},
            )

        self.assertEqual(response.status_code, 200)
        query, params = self.connection.cursor_instance.calls[-1]
        self.assertIn("creado_en = %s", query)
        self.assertEqual(params[0], datetime(2026, 11, 22, 12, 0))
        self.assertEqual(params[-2:], [7, 17])
        self.assertTrue(self.connection.committed)

    def test_invalid_registration_date_is_rejected_without_writing(self):
        with patch.object(app_module, "conectar", return_value=self.connection):
            response = self.client.put(
                "/api/clientes/7",
                json={"fecha_registro": "22/11/2026"},
            )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.connection.cursor_instance.calls, [])
