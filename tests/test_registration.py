import importlib
import io
import unittest
from unittest.mock import Mock, patch

import database


class RecordingCursor:
    def __init__(self):
        self.calls = []
        self._last_query = ""

    def execute(self, query, params=None):
        self._last_query = str(query)
        self.calls.append((self._last_query, params))

    def fetchone(self):
        if "SELECT usado, creado_por" in self._last_query:
            return (False, 7)
        if "RETURNING id" in self._last_query:
            return (42,)
        return (0,)


class RecordingConnection:
    def __init__(self):
        self.cursor_instance = RecordingCursor()
        self.committed = False
        self.rolled_back = False

    def cursor(self):
        return self.cursor_instance

    def commit(self):
        self.committed = True

    def rollback(self):
        self.rolled_back = True

    def close(self):
        pass


def load_app_module():
    startup_connection = RecordingConnection()
    with (
        patch.object(database, "inicializar_base"),
        patch.object(database, "conectar", return_value=startup_connection),
    ):
        return importlib.import_module("app")


app_module = load_app_module()


class RegistrationFieldsTest(unittest.TestCase):
    def setUp(self):
        app_module.app.config.update(TESTING=True)
        app_module.DB_DISPONIBLE = True
        self.client = app_module.app.test_client()

    @staticmethod
    def valid_payload():
        return {
            "token": "valid-token",
            "nombre": "María López",
            "nombres": "María",
            "apellidos": "López",
            "curp": "LOPM900101MDFPRR01",
            "fecha_nacimiento": "1990-01-01",
            "direccion": "Calle Uno 123",
            "telefono": "5512345678",
            "banco": "BBVA",
            "cuenta": "123456789012345678",
            "correo": "maria@example.com",
            "ingreso_mensual": "18500.50",
            "ocupacion": "Comerciante",
            "autoriza_historial": "true",
            "foto_frente": (io.BytesIO(b"front"), "front.jpg", "image/jpeg"),
            "foto_reverso": (io.BytesIO(b"back"), "back.png", "image/png"),
            "comprobante_domicilio": (io.BytesIO(b"proof"), "proof.pdf", "application/pdf"),
        }

    def test_admin_can_update_client_account_number(self):
        connection = RecordingConnection()
        with self.client.session_transaction() as session:
            session["usuario_id"] = 7
        with patch.object(app_module, "conectar", return_value=connection):
            response = self.client.put(
                "/api/clientes/42",
                json={"cuenta": "987654321012345678"},
            )

        self.assertEqual(response.status_code, 200)
        query, params = connection.cursor_instance.calls[-1]
        self.assertIn("cuenta = %s", query)
        self.assertEqual(params, ["987654321012345678", 42, 7])
        self.assertTrue(connection.committed)

    def test_admin_can_update_every_text_field(self):
        connection = RecordingConnection()
        with self.client.session_transaction() as session:
            session["usuario_id"] = 7
        payload = {
            "nombre": "María López",
            "nombres": "María",
            "apellidos": "López",
            "curp": "LOPM900101MDFPRR01",
            "fecha_nacimiento": "1990-01-01",
            "direccion": "Calle Uno 123",
            "telefono": "5512345678",
            "banco": "BBVA",
            "cuenta": "123456789012345678",
            "correo": "maria@example.com",
            "ingreso_mensual": "18500.50",
            "ocupacion": "Comerciante",
        }

        with patch.object(app_module, "conectar", return_value=connection):
            response = self.client.put("/api/clientes/42", json=payload)

        self.assertEqual(response.status_code, 200)
        query, params = connection.cursor_instance.calls[-1]
        columnas = [
            parte.split(" = ")[0]
            for parte in query.replace("UPDATE clientes SET ", "").split(" WHERE ")[0].split(", ")
        ]
        esperado = dict(payload)
        esperado["ingreso_mensual"] = 18500.5
        self.assertEqual(dict(zip(columnas, params[:-2])), esperado)
        self.assertEqual(params[-2:], [42, 7])
        self.assertTrue(connection.committed)

    def test_admin_update_rejects_invalid_monthly_income(self):
        connection = RecordingConnection()
        with self.client.session_transaction() as session:
            session["usuario_id"] = 7

        with patch.object(app_module, "conectar", return_value=connection):
            response = self.client.put(
                "/api/clientes/42", json={"ingreso_mensual": "no-numero"}
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn("ingreso", response.get_json()["error"])
        self.assertEqual(connection.cursor_instance.calls, [])

    def test_admin_update_still_notifies_on_state_change(self):
        connection = RecordingConnection()
        with self.client.session_transaction() as session:
            session["usuario_id"] = 7

        with (
            patch.object(app_module, "conectar", return_value=connection),
            patch.object(
                app_module, "enviar_correo_estado", return_value=(True, "ok")
            ) as enviar,
        ):
            response = self.client.put("/api/clientes/42", json={"estado": "APROBADO"})

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.get_json()["correo_enviado"])
        enviar.assert_called_once_with(42, 7, "APROBADO")

    def test_registration_accepts_account_number_and_defaults_bank(self):
        connection = RecordingConnection()
        datos = self.valid_payload()
        datos["banco"] = "Banorte"
        datos["cuenta"] = "1234567890"

        with patch.object(app_module, "conectar", return_value=connection):
            response = self.client.post(
                "/api/registro", data=datos, content_type="multipart/form-data"
            )

        self.assertEqual(response.status_code, 200)
        insert_call = next(
            call for call in connection.cursor_instance.calls if "INSERT INTO clientes" in call[0]
        )
        self.assertEqual(insert_call[1][8], "No especificado")
        self.assertEqual(insert_call[1][9], "1234567890")

    def test_registration_accepts_twenty_digits_and_rejects_twenty_one(self):
        for cuenta, esperado in (
            ("12345678901234567890", 200),
            ("123456789012345678901", 400),
        ):
            with self.subTest(cuenta=cuenta):
                datos = self.valid_payload()
                datos["cuenta"] = cuenta
                with patch.object(
                    app_module, "conectar", return_value=RecordingConnection()
                ):
                    respuesta = self.client.post(
                        "/api/registro", data=datos, content_type="multipart/form-data"
                    )
                self.assertEqual(respuesta.status_code, esperado)

    def test_registration_rejects_an_account_number_shorter_than_ten_digits(self):
        datos = self.valid_payload()
        datos["cuenta"] = "123456"

        with patch.object(app_module, "conectar", return_value=RecordingConnection()):
            response = self.client.post(
                "/api/registro", data=datos, content_type="multipart/form-data"
            )

        self.assertEqual(response.status_code, 400)
        self.assertIn("10 y 20", response.get_json()["error"])

    def test_registration_persists_every_figma_field_and_document(self):
        connection = RecordingConnection()

        with patch.object(app_module, "conectar", return_value=connection):
            response = self.client.post(
                "/api/registro",
                data=self.valid_payload(),
                content_type="multipart/form-data",
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["cliente_id"], 42)
        insert_call = next(call for call in connection.cursor_instance.calls if "INSERT INTO clientes" in call[0])
        query, params = insert_call
        for column in (
            "nombres",
            "apellidos",
            "curp",
            "fecha_nacimiento",
            "ingreso_mensual",
            "ocupacion",
            "comprobante_domicilio_data",
            "autoriza_historial",
        ):
            self.assertIn(column, query)
        self.assertEqual(query.count("%s"), len(params))
        self.assertEqual(params[2:6], ("María", "López", "LOPM900101MDFPRR01", "1990-01-01"))
        self.assertEqual(params[11], 18500.50)
        self.assertEqual(params[12], "Comerciante")
        self.assertIs(params[-1], True)
        self.assertTrue(connection.committed)

    def test_registration_schedules_notification_without_waiting_for_email(self):
        connection = RecordingConnection()
        worker = Mock()

        with (
            patch.object(app_module, "conectar", return_value=connection),
            patch.object(app_module.threading, "Thread", return_value=worker) as thread,
        ):
            response = self.client.post(
                "/api/registro",
                data=self.valid_payload(),
                content_type="multipart/form-data",
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["cliente_id"], 42)
        thread.assert_called_once_with(
            target=app_module._notificar_registro,
            args=(42, 7),
            daemon=True,
        )
        worker.start.assert_called_once()

    def test_registration_succeeds_even_when_email_delivery_fails(self):
        connection = RecordingConnection()

        with (
            patch.object(app_module, "conectar", return_value=connection),
            patch.object(app_module, "enviar_correo_estado", side_effect=RuntimeError("smtp down")),
        ):
            response = self.client.post(
                "/api/registro",
                data=self.valid_payload(),
                content_type="multipart/form-data",
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["cliente_id"], 42)

    def test_registration_rejects_a_missing_proof_of_address(self):
        payload = self.valid_payload()
        payload.pop("comprobante_domicilio")

        response = self.client.post(
            "/api/registro",
            data=payload,
            content_type="multipart/form-data",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("documentos requeridos", response.get_json()["error"])

    def test_registration_returns_json_when_request_exceeds_upload_limit(self):
        limite_anterior = app_module.app.config["MAX_CONTENT_LENGTH"]
        app_module.app.config["MAX_CONTENT_LENGTH"] = 128
        try:
            response = self.client.post(
                "/api/registro",
                data={
                    "foto_frente": (
                        io.BytesIO(b"x" * 256),
                        "front.jpg",
                        "image/jpeg",
                    ),
                },
                content_type="multipart/form-data",
            )
        finally:
            app_module.app.config["MAX_CONTENT_LENGTH"] = limite_anterior

        self.assertEqual(response.status_code, 413)
        self.assertIn("límite de carga", response.get_json()["error"])


if __name__ == "__main__":
    unittest.main()
