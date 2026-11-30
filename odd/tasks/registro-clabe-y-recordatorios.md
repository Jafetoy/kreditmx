# Registro CLABE/cuenta y recordatorios de pago

Objetivo: simplificar el registro bancario y avisar por correo antes del vencimiento de cada pago.
Branch: `figma-visual-redesign`. Entrega: commits por unidad en la rama, merge a `main` y deploy en Railway.
Runners: `venv\Scripts\python.exe -m unittest discover -s tests -v` y `node --test tests/*.cjs`.

## Specs

S1. "Al igual quiero que en el formulario de registro, solo pide clabe interbancaria. Ponle que sea clabe interbancaria o numero de cuenta."
    - Decisión del usuario: **Quitar Banco**. Queda un campo etiquetado "CLABE interbancaria o número de cuenta".
    - Acepta 18 dígitos de CLABE o 10 a 20 dígitos de número de cuenta; `banco` se guarda como "No especificado".
    - Verificación: `tests/test_registration.py`, validación en `js/registro.js` y marcado en `templates/registro.html`.

S2. "Tambien quiero que tenga una opción que cuando ya se acerque la fecha de pago del cliente y no ha pagado, le llegue un correo diciendole que se acerca su fecha de pago que no se atrase, cosas asi, Tu agregale."
    - Diseño elegido: ventana de 3 días antes del vencimiento calculado, sólo préstamos ACTIVOS, omitir si el pago ya está registrado.
    - Un correo por (préstamo, número de pago, fecha) mediante una fila única en `recordatorios_pago`; reintento si el envío falla.
    - Revisión periódica horaria iniciada en la primera petición; los workers de gunicorn comparten la restricción única de la BD.
    - Verificación: `tests/test_payment_reminders.py`, `app.py`, `correos.py` y `supabase_schema.sql`.

S3. "Y si haz commit, push y deploy."
    - Commits por unidad de comportamiento en la rama, push, merge a `main` y verificación del deploy en Railway.

## Tasks

T1 S1 inline — registro con un solo campo CLABE/cuenta y tests. Commit: pendiente.
T2 S2 inline — esquema de recordatorios, cálculo de vencimiento, envío y tests. Commit: pendiente.
T3 S3 inline — commit del trabajo previo de edición de cliente, push, merge a `main` y deploy. Commit: pendiente.

## Log

L1. "Al igual quiero que en el formulario de registro, solo pide clabe interbancaria. Ponle que sea clabe interbancaria o numero de cuenta. Tambien quiero que tenga una opción que cuando ya se acerque la fecha de pago del cliente y no ha pagado, le llegue un correo diciendole que se acerca su fecha de pago que no se atrase, cosas asi, Tu agregale. Y si haz commit, push y deploy."

L2. El usuario eligió "Quitar Banco (Recommended)" para el campo bancario del registro. Los recordatorios quedan a criterio de la implementación.

L3. Riesgo alto identificado: T2 crea una tabla nueva en la base de datos de producción; se aplica con `CREATE TABLE IF NOT EXISTS` y se verifica de forma independiente.
