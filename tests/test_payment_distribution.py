import unittest
from datetime import date
from decimal import Decimal

from distribucion_pagos import (
    calcular_distribuciones_interes_primero,
    recalcular_distribuciones_prestamo,
)


class DistributionCursor:
    def __init__(self, payments):
        self.payments = payments
        self.query = ""
        self.params = None
        self.calls = []

    def execute(self, query, params=None):
        self.query = str(query)
        self.params = params
        self.calls.append((self.query, params))

    def fetchone(self):
        if "FROM prestamos" in self.query:
            return (Decimal("3000.00"), Decimal("4500.00"))
        return None

    def fetchall(self):
        if "FROM pagos" in self.query:
            return self.payments
        return []


class PaymentDistributionTest(unittest.TestCase):
    def test_first_450_payment_goes_entirely_to_interest_gains(self):
        allocations = calcular_distribuciones_interes_primero(
            Decimal("3000.00"),
            Decimal("4500.00"),
            [(1, 1, date(2026, 11, 30), Decimal("450.00"))],
        )

        self.assertEqual(
            allocations,
            [(1, Decimal("225.00"), Decimal("0.00"), Decimal("225.00"))],
        )

    def test_interest_is_split_until_exhausted_then_remainder_goes_to_fund(self):
        payments = [
            (4, 4, date(2026, 12, 30), Decimal("450.00")),
            (3, 3, date(2026, 12, 15), Decimal("700.00")),
            (1, 1, date(2026, 11, 30), Decimal("450.00")),
            (2, 2, date(2026, 11, 15), Decimal("450.00")),
        ]

        allocations = calcular_distribuciones_interes_primero(
            Decimal("3000.00"), Decimal("4500.00"), payments
        )

        self.assertEqual(
            allocations,
            [
                (2, Decimal("225.00"), Decimal("0.00"), Decimal("225.00")),
                (1, Decimal("225.00"), Decimal("0.00"), Decimal("225.00")),
                (3, Decimal("300.00"), Decimal("100.00"), Decimal("300.00")),
                (4, Decimal("0.00"), Decimal("450.00"), Decimal("0.00")),
            ],
        )

    def test_odd_interest_cent_is_assigned_to_admin(self):
        allocations = calcular_distribuciones_interes_primero(
            Decimal("3000.00"),
            Decimal("3000.01"),
            [(1, 1, date(2026, 11, 30), Decimal("0.01"))],
        )

        self.assertEqual(
            allocations,
            [(1, Decimal("0.00"), Decimal("0.00"), Decimal("0.01"))],
        )

    def test_zero_interest_allocates_the_entire_payment_to_fund(self):
        allocations = calcular_distribuciones_interes_primero(
            Decimal("3000.00"),
            Decimal("3000.00"),
            [(1, 1, date(2026, 11, 30), Decimal("450.00"))],
        )

        self.assertEqual(
            allocations,
            [(1, Decimal("0.00"), Decimal("450.00"), Decimal("0.00"))],
        )

    def test_negative_historical_payment_stops_recalculation(self):
        with self.assertRaisesRegex(ValueError, "cannot be negative"):
            calcular_distribuciones_interes_primero(
                Decimal("3000.00"),
                Decimal("4500.00"),
                [(1, 1, date(2026, 11, 30), Decimal("-0.01"))],
            )

    def test_recalculation_reads_payment_chronology_and_returns_all_rows(self):
        cursor = DistributionCursor(
            [
                (9, 2, date(2026, 12, 15), Decimal("450.00")),
                (8, 1, date(2026, 11, 30), Decimal("450.00")),
            ]
        )

        allocations = recalcular_distribuciones_prestamo(cursor, 12, guardar=False)

        self.assertEqual(
            allocations,
            [
                (8, Decimal("225.00"), Decimal("0.00"), Decimal("225.00")),
                (9, Decimal("225.00"), Decimal("0.00"), Decimal("225.00")),
            ],
        )
        self.assertIn("ORDER BY fecha_pago, numero_pago, id", cursor.calls[-1][0])


if __name__ == "__main__":
    unittest.main()
