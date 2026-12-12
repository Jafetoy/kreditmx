import importlib
import unittest
from datetime import date
from unittest.mock import Mock, patch

import correos
import database


class ReminderCursor:
    def __init__(self, prestamos, pagos_registrados=(), conflicto=False):
        self.calls = []
        self.prestamos = list(prestamos)
        self.pagos_registrados = list(pagos_registrados)
        self.conflicto = conflicto
        self._ultima = ""

    def execute(self, query, params=None):
        self._ultima = str(query)
        self.calls.append((self._ultima, params))

    def fetchall(self):
        if "FROM pagos WHERE prestamo_id" in self._ultima:
            return self.pagos_registrados
        return self.prestamos

    def fetchone(self):
        if "INSERT INTO recordatorios_pago" in self._ultima:
            return None if self.conflicto else (1,)
        return None


class ReminderConnection:
    def __init__(self, cursor):
        self.cursor_instance = cursor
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
    startup_connection = ReminderConnection(ReminderCursor([]))
    with (
        patch.object(database, "inicializar_base"),
        patch.object(database, "conectar", return_value=startup_connection),
    ):
        return importlib.import_module("app")


app_module = load_app_module()

PRESTAMO = (
    1, 6, date(2026, 12, 1), "mensual", 1800, 7, 42, "cliente@example.com"
)


class PaymentRemindersTest(unittest.TestCase):
    def test_reminder_is_sent_three_days_before_due_date(self):
        cursor = ReminderCursor([PRESTAMO])
        conexion = ReminderConnection(cursor)
        enviar = Mock(return_value=(True, "enviado"))

        with (
            patch.object(app_module, "conectar", return_value=conexion),
            patch.object(app_module, "enviar_recordatorio_pago", enviar),
        ):
            enviados = app_module.enviar_recordatorios_pagos(
                hoy=date(2026, 12, 29)
            )

        self.assertEqual(enviados, 1)
        enviar.assert_called_once_with(42, 7, date(2027, 1, 1), 300.0)
        self.assertTrue(
            any("INSERT INTO recordatorios_pago" in consulta for consulta, _ in cursor.calls)
        )
        self.assertTrue(conexion.committed)

    def test_no_reminder_when_the_payment_was_already_recorded(self):
        cursor = ReminderCursor([PRESTAMO], pagos_registrados=[(1,)])
        enviar = Mock(return_value=(True, "enviado"))

        with (
            patch.object(app_module, "conectar", return_value=ReminderConnection(cursor)),
            patch.object(app_module, "enviar_recordatorio_pago", enviar),
        ):
            enviados = app_module.enviar_recordatorios_pagos(
                hoy=date(2026, 12, 29)
            )

        self.assertEqual(enviados, 0)
        enviar.assert_not_called()

    def test_first_unpaid_installment_is_reminded_when_payments_are_out_of_order(self):
        cursor = ReminderCursor([PRESTAMO], pagos_registrados=[(3,)])
        enviar = Mock(return_value=(True, "enviado"))

        with (
            patch.object(app_module, "conectar", return_value=ReminderConnection(cursor)),
            patch.object(app_module, "enviar_recordatorio_pago", enviar),
        ):
            enviados = app_module.enviar_recordatorios_pagos(
                hoy=date(2026, 12, 29)
            )

        self.assertEqual(enviados, 1)
        enviar.assert_called_once_with(42, 7, date(2027, 1, 1), 300.0)

    def test_next_reminder_uses_the_registered_first_payment_as_schedule_anchor(self):
        prestamo_quincenal = (
            1, 3, date(2026, 11, 30), "quincenal", 900, 7, 42,
            "cliente@example.com",
        )
        cursor = ReminderCursor(
            [prestamo_quincenal],
            pagos_registrados=[(1, date(2026, 11, 30))],
        )
        enviar = Mock(return_value=(True, "enviado"))

        with (
            patch.object(app_module, "conectar", return_value=ReminderConnection(cursor)),
            patch.object(app_module, "enviar_recordatorio_pago", enviar),
        ):
            enviados = app_module.enviar_recordatorios_pagos(
                hoy=date(2026, 12, 12)
            )

        self.assertEqual(enviados, 1)
        enviar.assert_called_once_with(42, 7, date(2026, 12, 15), 300.0)

    def test_existing_marker_prevents_a_duplicate_email(self):
        cursor = ReminderCursor([PRESTAMO], conflicto=True)
        enviar = Mock(return_value=(True, "enviado"))

        with (
            patch.object(app_module, "conectar", return_value=ReminderConnection(cursor)),
            patch.object(app_module, "enviar_recordatorio_pago", enviar),
        ):
            enviados = app_module.enviar_recordatorios_pagos(
                hoy=date(2026, 12, 29)
            )

        self.assertEqual(enviados, 0)
        enviar.assert_not_called()

    def test_failed_delivery_releases_the_marker_for_a_retry(self):
        cursor = ReminderCursor([PRESTAMO])
        enviar = Mock(return_value=(False, "Resend caído"))

        with (
            patch.object(app_module, "conectar", return_value=ReminderConnection(cursor)),
            patch.object(app_module, "enviar_recordatorio_pago", enviar),
        ):
            enviados = app_module.enviar_recordatorios_pagos(
                hoy=date(2026, 12, 29)
            )

        self.assertEqual(enviados, 0)
        self.assertTrue(
            any("DELETE FROM recordatorios_pago" in consulta for consulta, _ in cursor.calls)
        )

    def test_quincenal_due_dates_land_on_the_fifteenth_and_thirtieth(self):
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2026, 12, 1), "quincenal", 1),
            date(2026, 12, 15),
        )
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2026, 12, 1), "quincenal", 2),
            date(2026, 12, 30),
        )
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2026, 12, 1), "quincenal", 3),
            date(2027, 1, 15),
        )
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2026, 12, 1), "quincenal", 4),
            date(2027, 1, 30),
        )

    def test_quincenal_due_dates_skip_dates_on_or_before_the_start(self):
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2026, 12, 15), "quincenal", 1),
            date(2026, 12, 30),
        )
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2026, 12, 31), "quincenal", 1),
            date(2027, 1, 15),
        )

    def test_quincenal_due_dates_skip_next_payday_when_start_is_within_three_days(self):
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2026, 12, 12), "quincenal", 1),
            date(2026, 12, 30),
        )
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2026, 12, 13), "quincenal", 1),
            date(2026, 12, 30),
        )
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2026, 12, 14), "quincenal", 1),
            date(2026, 12, 30),
        )
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2026, 12, 11), "quincenal", 1),
            date(2026, 12, 15),
        )
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2026, 12, 26), "quincenal", 1),
            date(2026, 12, 30),
        )
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2026, 12, 27), "quincenal", 1),
            date(2027, 1, 15),
        )
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2026, 12, 29), "quincenal", 1),
            date(2027, 1, 15),
        )
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2027, 2, 25), "quincenal", 1),
            date(2027, 3, 15),
        )

    def test_registered_first_payment_anchors_remaining_quincenal_due_dates(self):
        self.assertEqual(
            app_module.fecha_proximo_pago(
                date(2026, 11, 30), "quincenal", 1, date(2026, 11, 30)
            ),
            date(2026, 11, 30),
        )
        self.assertEqual(
            app_module.fecha_proximo_pago(
                date(2026, 11, 30), "quincenal", 2, date(2026, 11, 30)
            ),
            date(2026, 12, 15),
        )
        self.assertEqual(
            app_module.fecha_proximo_pago(
                date(2026, 11, 30), "quincenal", 3, date(2026, 11, 30)
            ),
            date(2026, 12, 30),
        )

    def test_quincenal_due_dates_clamp_short_months_to_their_last_day(self):
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2027, 1, 1), "quincenal", 4),
            date(2027, 2, 28),
        )
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2028, 1, 1), "quincenal", 4),
            date(2028, 2, 29),
        )

    def test_monthly_due_date_clamps_short_months(self):
        self.assertEqual(
            app_module.fecha_proximo_pago(date(2026, 1, 31), "mensual", 1),
            date(2026, 2, 28),
        )

    def test_reminder_email_helper_uses_resend_with_the_due_date(self):
        with (
            patch.object(correos, "correo_configurado", return_value=True),
            patch.object(
                correos, "obtener_correo_cliente",
                return_value=("María", "maria@example.com"),
            ),
            patch.object(
                correos, "enviar_por_resend", return_value=(True, "ok")
            ) as enviar,
            patch.object(correos, "cargar_logo", return_value=None),
            patch.object(correos, "RESEND_API_KEY", "re_test"),
        ):
            enviado, detalle = correos.enviar_recordatorio_pago(
                42, 7, date(2026, 12, 1), 300.0
            )

        self.assertTrue(enviado)
        self.assertEqual(detalle, "ok")
        argumentos = enviar.call_args.args
        self.assertEqual(argumentos[1], "maria@example.com")
        self.assertIn("01/12/2026", argumentos[3])
