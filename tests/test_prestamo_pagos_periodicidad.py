import datetime
import importlib
import unittest
from unittest.mock import patch

import database


class PrestamoPagosCursor:
    def __init__(self):
        self.calls = []
        self.query = ""

    def execute(self, query, params=None):
        self.query = str(query)
        self.calls.append((self.query, params))

    def fetchone(self):
        if "FROM prestamos p JOIN clientes c" in self.query:
            return (
                "Ana Lopez",
                12000.00,
                6,
                datetime.date(2026, 12, 1),
                "quincenal",
            )
        return None

    def fetchall(self):
        return []


class PrestamoPagosConnection:
    def __init__(self):
        self.cursor_instance = PrestamoPagosCursor()

    def cursor(self):
        return self.cursor_instance

    def commit(self):
        pass

    def close(self):
        pass


def load_app_module():
    startup_connection = PrestamoPagosConnection()
    with (
        patch.object(database, "inicializar_base"),
        patch.object(database, "conectar", return_value=startup_connection),
    ):
        return importlib.import_module("app")


app_module = load_app_module()


class PrestamoPagosPeriodicidadTest(unittest.TestCase):
    def setUp(self):
        app_module.app.config.update(TESTING=True)
        app_module.DB_DISPONIBLE = True
        self.client = app_module.app.test_client()
        self.connection = PrestamoPagosConnection()
        with self.client.session_transaction() as session:
            session["usuario_id"] = 17

    def test_pagos_endpoint_reports_loan_periodicity_for_pdf_calendar(self):
        with patch.object(app_module, "conectar", return_value=self.connection):
            response = self.client.get("/api/prestamos/42/pagos")

        self.assertEqual(response.status_code, 200)
        datos = response.get_json()
        self.assertEqual(datos["periodicidad"], "quincenal")

        # La respuesta existente se conserva.
        self.assertEqual(datos["cliente"], "Ana Lopez")
        self.assertEqual(datos["total"], 12000.00)
        self.assertEqual(datos["numero_pagos"], 6)
        self.assertEqual(datos["fecha_inicio"], "2026-12-01")
        self.assertEqual(datos["pagos"], [])


if __name__ == "__main__":
    unittest.main()
