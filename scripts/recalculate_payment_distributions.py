"""Recalculate legacy payment distributions after reviewing a dry-run."""

import argparse
from decimal import Decimal

from database import conectar
from distribucion_pagos import (
    calcular_distribuciones_prestamo,
    guardar_distribuciones_pagos,
)


def recalcular_todos(conexion, aplicar=False):
    cursor = conexion.cursor()
    cursor.execute("SELECT id FROM prestamos ORDER BY id")
    prestamos = cursor.fetchall()
    pagos_recalculados = 0
    totales = {
        "inversionista": Decimal("0.00"),
        "fondo": Decimal("0.00"),
        "admin": Decimal("0.00"),
    }

    try:
        for (prestamo_id,) in prestamos:
            distribuciones = calcular_distribuciones_prestamo(
                cursor, prestamo_id, bloquear=aplicar
            )
            pagos_recalculados += len(distribuciones)
            for _, inversionista, fondo, admin in distribuciones:
                totales["inversionista"] += inversionista
                totales["fondo"] += fondo
                totales["admin"] += admin
            if aplicar:
                guardar_distribuciones_pagos(cursor, distribuciones)
                # Each loan is atomic and safe to recalculate again if interrupted.
                conexion.commit()
    except Exception:
        if aplicar:
            conexion.rollback()
        raise

    return len(prestamos), pagos_recalculados, totales


def main(argv=None):
    parser = argparse.ArgumentParser(
        description=(
            "Recalcula la distribución histórica de pagos: interés primero, "
            "mitad para admin e inversionista y remanente al fondo."
        )
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Escribe los cambios; sin esta opción solo muestra el alcance.",
    )
    argumentos = parser.parse_args(argv)

    conexion = conectar()
    try:
        total_prestamos, total_pagos, totales = recalcular_todos(
            conexion, aplicar=argumentos.apply
        )
    finally:
        conexion.close()

    modo = "Aplicado" if argumentos.apply else "Simulación, sin cambios"
    print(
        f"{modo}: {total_pagos} pagos en "
        f"{total_prestamos} préstamos revisados."
    )
    print(
        "Distribución total prevista/aplicada — "
        f"inversionista: ${totales['inversionista']:.2f}, "
        f"admin: ${totales['admin']:.2f}, fondo: ${totales['fondo']:.2f}."
    )
    if not argumentos.apply:
        print("Revisá el resultado y ejecutá de nuevo con --apply para escribir.")


if __name__ == "__main__":
    main()
