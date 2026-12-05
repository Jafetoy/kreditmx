Objective: Allocate each payment to remaining loan interest first, split interest gains equally, and route principal recovery to the investment fund.
Branch: `feature/interest-first-distribution` | Delivery: `ask-on-risk` | Forecast: approximately 280 authored changed lines.
Test runner: `python -m unittest discover -s tests`

## Specs

### S1 — Interest-first payment allocation

User request (verbatim):

> Cuando el cliente realice un pago, descontarlo de los intereses y abonarlo a ganancia que se divida  mitad para el admin y mitad para el inversionista. Al momento que ya no haya intereses, el pago se va a fondo de inversión. Por ejemplo, pago $450 y debe 3000 más 1500 de intereses, el primer pago se debe descontar de intereses y asi sucesivamenta hasta liquidar los intereses. El remanente del pago y los pagos subsecuentes al fondo disponible.

Acceptance:
- Each payment consumes the loan's remaining interest before any amount is allocated to fund principal recovery.
- The interest portion is split 50/50 between admin and investor; any part beyond remaining interest and all later payments go to the investment fund.
- For principal `$3,000`, interest `$1,500`, and a `$450` payment, `$225` is allocated to admin gains, `$225` to investor gains, and `$0` to fund.
- Re-evaluate a loan's payment distributions after a new payment or a corrected payment date so the distribution follows actual payment chronology.
- Keep payment amounts, payment balances, and recorded withdrawals unchanged when recalculating allocations.

### S2 — Recalculate historical distributions

User confirmation (verbatim):

> OK, si recalcula

Acceptance:
- Provide a documented, idempotent, operator-run backfill that recalculates existing payment distributions with S1's rule, including missing distribution rows.
- Do not run the backfill against any remote database in this task.

Assumption: Historical order is actual payment date, then installment number, then payment ID; an odd cent in an interest allocation is assigned to admin as the deterministic cent remainder.

## Tasks

- T1 | S1-S2 | inline | implemented; checks passed | commit: pending | Risk: item 1 (recomputes persisted financial allocations)

## Log

- L1: Cuando el cliente realice un pago, descontarlo de los intereses y abonarlo a ganancia que se divida  mitad para el admin y mitad para el inversionista. Al momento que ya no haya intereses, el pago se va a fondo de inversión. Por ejemplo, pago $450 y debe 3000 más 1500 de intereses, el primer pago se debe descontar de intereses y asi sucesivamenta hasta liquidar los intereses. El remanente del pago y los pagos subsecuentes al fondo disponible.
- L2: OK, si recalcula
- L3: Architecture map found that `distribucion_pagos` currently drives available fund and admin/investor gains, while historical payments may lack distribution rows; the backfill must update or insert allocations without rewriting payment or withdrawal history.

- L4: Implemented distribucion_pagos.py with cent-safe interest-first allocation and chronology-based recomputation; new payments and corrected payment dates trigger recalculation. Added an idempotent dry-run-by-default operator backfill with per-loan locking and documented the reviewed --apply workflow. python -m unittest discover -s tests passed (63 tests); focused Python (12) and JS (3) checks, syntax checks, and git diff --check passed. Live database backfill was not run; Engram mirror remains pending because host session identity is unavailable.
