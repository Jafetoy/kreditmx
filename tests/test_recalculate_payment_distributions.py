import unittest
from datetime import date
from decimal import Decimal

from scripts.recalculate_payment_distributions import recalcular_todos


class BackfillCursor:
    def __init__(self):
        self.query = ""
        self.calls = []

    def execute(self, query, params=None):
        self.query = str(query)
        self.calls.append((self.query, params))

    def fetchall(self):
        if "SELECT id FROM prestamos ORDER BY id" in self.query:
            return [(42,)]
        if "FROM pagos" in self.query:
            return [(88, 1, date(2026, 11, 30), Decimal("450.00"))]
        return []

    def fetchone(self):
        if "FROM prestamos" in self.query:
            return (Decimal("3000.00"), Decimal("4500.00"))
        return None


class BackfillConnection:
    def __init__(self):
        self.cursor_instance = BackfillCursor()
        self.commits = 0
        self.rollbacks = 0

    def cursor(self):
        return self.cursor_instance

    def commit(self):
        self.commits += 1

    def rollback(self):
        self.rollbacks += 1


class RecalculatePaymentDistributionsTest(unittest.TestCase):
    def test_default_dry_run_does_not_write_or_commit(self):
        connection = BackfillConnection()

        loans, payments, totals = recalcular_todos(connection)
        self.assertEqual((loans, payments), (1, 1))
        self.assertEqual(
            totals,
            {
                "inversionista": Decimal("225.00"),
                "fondo": Decimal("0.00"),
                "admin": Decimal("225.00"),
            },
        )

        queries = [query for query, _ in connection.cursor_instance.calls]
        self.assertFalse(any("INSERT INTO distribucion_pagos" in query for query in queries))
        self.assertFalse(any("FOR UPDATE" in query for query in queries))
        self.assertEqual(connection.commits, 0)

    def test_apply_upserts_missing_or_existing_rows_and_commits_per_loan(self):
        connection = BackfillConnection()

        loans, payments, totals = recalcular_todos(connection, aplicar=True)
        self.assertEqual((loans, payments), (1, 1))
        self.assertEqual(totals["admin"], Decimal("225.00"))

        queries = [query for query, _ in connection.cursor_instance.calls]
        self.assertTrue(any("INSERT INTO distribucion_pagos" in query for query in queries))
        self.assertTrue(any("ON CONFLICT (pago_id) DO UPDATE" in query for query in queries))
        self.assertTrue(any("FOR UPDATE" in query for query in queries))
        write = next(
            params
            for query, params in connection.cursor_instance.calls
            if "INSERT INTO distribucion_pagos" in query
        )
        self.assertEqual(
            write,
            (88, Decimal("225.00"), Decimal("0.00"), Decimal("225.00")),
        )
        self.assertEqual(connection.commits, 1)
        self.assertEqual(connection.rollbacks, 0)


if __name__ == "__main__":
    unittest.main()
