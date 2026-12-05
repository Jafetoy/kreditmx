# kredimx# kredimx

Sistema de préstamos (Flask + PostgreSQL/Supabase).

## Recalcular la distribución histórica de pagos

Los pagos nuevos aplican primero al interés pendiente. Esa parte se reparte en mitades iguales entre el administrador y el inversionista; el remanente y los pagos posteriores se asignan al fondo.

Para revisar cuántos préstamos y pagos se recalcularían sin escribir cambios:

```powershell
python -m scripts.recalculate_payment_distributions
```

La simulación también muestra los totales previstos para inversionista, administrador y fondo, sin incluir datos personales.

Después de revisar el alcance y crear un respaldo de la base de datos, aplicar el recálculo histórico con:

```powershell
python -m scripts.recalculate_payment_distributions --apply
```

El proceso actualiza o crea las filas de `distribucion_pagos` y puede repetirse de forma segura. No modifica montos pagados, saldos de pagos ni retiros registrados. Cada préstamo se procesa en una transacción y se bloquea durante el recálculo para serializarlo con nuevos pagos y correcciones de fecha.
