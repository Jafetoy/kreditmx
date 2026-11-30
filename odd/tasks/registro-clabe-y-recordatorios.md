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

T1 S1 inline — registro con un solo campo CLABE/cuenta y tests. Commit: `d78fc86`.
T2 S2 inline — esquema de recordatorios, cálculo de vencimiento, envío y tests. Commit: `714df2a`.
T3 S3 inline — edición de cliente (`b6f54d0`), push, merge a `main` (`c91d066`) y deploy (`5c894525`).

## Log

L1. "Al igual quiero que en el formulario de registro, solo pide clabe interbancaria. Ponle que sea clabe interbancaria o numero de cuenta. Tambien quiero que tenga una opción que cuando ya se acerque la fecha de pago del cliente y no ha pagado, le llegue un correo diciendole que se acerca su fecha de pago que no se atrase, cosas asi, Tu agregale. Y si haz commit, push y deploy."

L2. El usuario eligió "Quitar Banco (Recommended)" para el campo bancario del registro. Los recordatorios quedan a criterio de la implementación.

L3. Riesgo alto identificado: T2 crea una tabla nueva en la base de datos de producción; se aplica con `CREATE TABLE IF NOT EXISTS` y se verifica de forma independiente.

L4. Verificación observada: `venv\Scripts\python.exe -m unittest discover -s tests -v` → 45 pruebas OK; `node --test tests/*.cjs` → 11 pruebas OK. El verificador independiente encontró dos bloqueadores: un `banco` enviado a mano se seguía guardando y `MAX(numero_pago)+1` saltaba cuotas impagas fuera de orden. Ambos se corrigieron y el recheck los marcó RESOLVED. `gentle-ai review assess` dio `medium/under_budget` en las tres unidades, sin revisión nativa obligatoria.

L5. Migración aplicada en producción con `railway run`: `recordatorios_pago` existe con 5 columnas y 0 filas. El código confirma cada marca antes de pasar al siguiente préstamo, para no repetir correos si falla una operación posterior.

L6. Entrega: `origin/figma-visual-redesign` y `origin/main` en `c91d066`. Deploy de Railway `5c894525-aac7-42a9-9064-f29938c70658` con estado SUCCESS. `https://www.kreditmx.com/registro` responde 200, contiene «CLABE interbancaria o número de cuenta», no contiene `name="banco"` y el campo acepta `maxlength="20"`. La raíz responde 200 y los logs de gunicorn no muestran errores.
