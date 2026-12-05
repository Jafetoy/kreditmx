"""Interest-first payment allocation and persistence helpers."""

from decimal import Decimal, ROUND_HALF_UP


CENTAVO = Decimal("0.01")


def _dinero(valor):
    return Decimal(str(valor)).quantize(CENTAVO, rounding=ROUND_HALF_UP)


def _clave_cronologica(pago):
    fecha = pago[2]
    fecha_texto = fecha.isoformat() if hasattr(fecha, "isoformat") else str(fecha)
    return fecha_texto, int(pago[1]), int(pago[0])


def calcular_distribuciones_interes_primero(monto_principal, total, pagos):
    """Return (payment_id, investor, fund, admin) allocations in payment order.

    Interest is the amount above principal. An odd cent in an interest split
    goes to admin so the persisted allocations always sum to the payment.
    Each payment is a tuple of (id, numero_pago, fecha_pago, monto).
    """
    principal = _dinero(monto_principal)
    total_prestamo = _dinero(total)
    interes_restante = max(total_prestamo - principal, Decimal("0.00"))
    resultado = []

    for pago_id, numero_pago, fecha_pago, monto in sorted(pagos, key=_clave_cronologica):
        monto_pago = _dinero(monto)
        if monto_pago < 0:
            raise ValueError("Payment amounts cannot be negative.")

        interes_aplicado = min(monto_pago, interes_restante)
        centavos_interes = int(interes_aplicado * 100)
        centavos_inversionista = centavos_interes // 2
        inversionista = Decimal(centavos_inversionista) / 100
        admin = interes_aplicado - inversionista
        fondo = monto_pago - interes_aplicado

        resultado.append(
            (
                int(pago_id),
                inversionista.quantize(CENTAVO),
                fondo.quantize(CENTAVO),
                admin.quantize(CENTAVO),
            )
        )
        interes_restante -= interes_aplicado

    return resultado


def calcular_distribuciones_prestamo(cursor, prestamo_id, bloquear=True):
    consulta_prestamo = "SELECT monto, total FROM prestamos WHERE id = %s"
    if bloquear:
        consulta_prestamo += " FOR UPDATE"
    cursor.execute(consulta_prestamo, (prestamo_id,))
    prestamo = cursor.fetchone()
    if not prestamo:
        raise ValueError("Loan not found while recalculating payment distributions.")

    cursor.execute(
        "SELECT id, numero_pago, fecha_pago, monto FROM pagos "
        "WHERE prestamo_id = %s ORDER BY fecha_pago, numero_pago, id",
        (prestamo_id,),
    )
    pagos = cursor.fetchall()
    return calcular_distribuciones_interes_primero(prestamo[0], prestamo[1], pagos)


def guardar_distribuciones_pagos(cursor, distribuciones):
    for pago_id, inversionista, fondo, admin in distribuciones:
        cursor.execute(
            "INSERT INTO distribucion_pagos (pago_id, inversionista, fondo, admin) "
            "VALUES (%s, %s, %s, %s) "
            "ON CONFLICT (pago_id) DO UPDATE SET "
            "inversionista = EXCLUDED.inversionista, "
            "fondo = EXCLUDED.fondo, admin = EXCLUDED.admin",
            (pago_id, inversionista, fondo, admin),
        )


def recalcular_distribuciones_prestamo(
    cursor, prestamo_id, guardar=True, bloquear=True
):
    distribuciones = calcular_distribuciones_prestamo(
        cursor, prestamo_id, bloquear=bloquear
    )
    if guardar:
        guardar_distribuciones_pagos(cursor, distribuciones)
    return distribuciones
