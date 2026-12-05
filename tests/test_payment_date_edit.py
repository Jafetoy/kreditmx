import importlib
import unittest
from datetime import date
from unittest.mock import patch

import database


class PaymentDateCursor:
    def __init__(self, payment_exists=True):
        self.calls = []
        self.query = ""
        self.params = None
        self.payment_exists = payment_exists

    def execute(self, query, params=None):
        self.query = str(query)
        self.params = params
        self.calls.append((self.query, params))

    def fetchone(self):
        if "FROM pagos pago" in self.query:
            return (1,) if self.payment_exists else None
        return None


class PaymentDateConnection:
    def __init__(self, payment_exists=True):
        self.cursor_instance = PaymentDateCursor(payment_exists)
        self.committed = False
        self.closed = False

    def cursor(self):
        return self.cursor_instance

    def commit(self):
        self.committed = True

    def close(self):
        self.closed = True


def load_app_module():
    startup_connection = PaymentDateConnection()
    with (
        patch.object(database, "inicializar_base"),
        patch.object(database, "conectar", return_value=startup_connection),
    ):
        return importlib.import_module("app")


app_module = load_app_module()


class PaymentDateEditTest(unittest.TestCase):
    def setUp(self):
        app_module.app.config.update(TESTING=True)
        app_module.DB_DISPONIBLE = True
        self.client = app_module.app.test_client()
        self.connection = PaymentDateConnection()
        with self.client.session_transaction() as session:
            session["usuario_id"] = 17

    def test_owner_can_update_a_payment_date_without_changing_amounts(self):
        with (
            patch.object(app_module, "conectar", return_value=self.connection),
            patch.object(app_module, "recalcular_distribuciones_prestamo") as recalcular,
        ):
            response = self.client.patch(
                "/api/prestamos/42/pagos/1",
                json={"fecha_pago": "2026-11-30"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), {"success": True, "fecha_pago": "2026-11-30"})
        queries = self.connection.cursor_instance.calls
        self.assertIn("p.creado_por = %s", queries[0][0])
        self.assertEqual(queries[0][1], (42, 1, 17))
        self.assertIn("UPDATE pagos SET fecha_pago = %s", queries[1][0])
        self.assertEqual(queries[1][1], (date(2026, 11, 30), 42, 1))
        recalcular.assert_called_once_with(self.connection.cursor_instance, 42)
        self.assertTrue(self.connection.committed)
        self.assertTrue(self.connection.closed)

    def test_invalid_payment_date_is_rejected_without_opening_the_database(self):
        with patch.object(app_module, "conectar") as conectar:
            response = self.client.patch(
                "/api/prestamos/42/pagos/1",
                json={"fecha_pago": "30/11/2026"},
            )

        self.assertEqual(response.status_code, 400)
        conectar.assert_not_called()

    def test_missing_payment_cannot_be_updated(self):
        connection = PaymentDateConnection(payment_exists=False)
        with patch.object(app_module, "conectar", return_value=connection):
            response = self.client.patch(
                "/api/prestamos/42/pagos/1",
                json={"fecha_pago": "2026-11-30"},
            )

        self.assertEqual(response.status_code, 404)
        self.assertEqual(len(connection.cursor_instance.calls), 1)
        self.assertFalse(connection.committed)


if __name__ == "__main__":
    unittest.main()
