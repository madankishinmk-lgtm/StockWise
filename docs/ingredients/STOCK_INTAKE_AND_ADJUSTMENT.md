# StockWise — Stock Intake & Stock Adjustment (Phase 3B)

## Overview

Phase 3B integrates atomic raw ingredient **Stock Intake** and **Stock Adjustment** directly into `/ingredients`, building on Phase 2A's inventory ledger tables (`public.ingredient_stock_balances`, `public.ingredient_movements`), Phase 2B's server-verified RBAC, and Phase 3A's ingredient catalog.

## Database Migration (`20261130000006_ingredient_stock_intake_and_adjustment_rpcs.sql`)

Because direct `INSERT`/`UPDATE`/`DELETE` privileges on `public.ingredient_stock_balances` and `public.ingredient_movements` are intentionally revoked from `authenticated` (to preserve append-only ledger integrity and column-level financial isolation), Phase 3B introduces a forward migration with:

1. **Idempotency Index (`uq_ingredient_movements_idempotency`):**
   - Partial unique index on `public.ingredient_movements (reference_type, reference_id)` where `reference_type IN ('stock_intake', 'manual_adjustment') AND reference_id IS NOT NULL`.
   - Reuses the existing `reference_type` and `reference_id` columns without altering existing ledger table structure or conflicting with `production_batch` multi-ingredient movements.
2. **`public.record_ingredient_stock_intake(...)`:**
   - `SECURITY DEFINER`, `SET search_path = ''`, internal `public.is_active_owner()` guard.
   - Locks `public.ingredient_stock_balances` with `FOR UPDATE`.
   - Validates finite positive `p_quantity` (`numeric(14,3)`), finite positive `p_unit_cost` (`numeric(16,4)`), active ingredient status, and non-null `p_idempotency_key`.
   - Computes exact PostgreSQL `NUMERIC` valuation (`round(qty * unit_cost, 2)`), updates `quantity_on_hand` and `total_value`, and appends a `stock_in` ledger entry atomically.
   - Replays idempotently (`was_duplicate = true`) if the same `p_idempotency_key` is retried for the same ingredient.
3. **`public.record_ingredient_stock_adjustment(...)`:**
   - `SECURITY DEFINER`, `SET search_path = ''`, internal `public.is_active_owner()` guard.
   - Supports `increase` (`adjustment_in`) and `decrease` (`adjustment_out`) with a mandatory non-blank `p_reason`.
   - Locks `public.ingredient_stock_balances` with `FOR UPDATE`, rejects decreases exceeding `quantity_on_hand` (`ERRCODE 22023`), preserves weighted-average unit cost, and enforces the zero-stock-zero-value residual absorption invariant when `quantity_after = 0`.

## Local & Hosted Migration Procedure

- **Local Supabase:**
  ```bash
  npx supabase db reset
  npx supabase test db
  ```
- **Hosted Supabase (only when authorized and ready to deploy):**
  ```bash
  npx supabase db push
  ```

## Security & RBAC

| Role | Stock Intake | Stock Adjustment | View Operational Quantities |
|---|---|---|---|
| `owner` | Allowed (Server Action + Service + PostgreSQL RPC) | Allowed (Server Action + Service + PostgreSQL RPC) | Allowed (`v_ingredient_stock_quantities`) |
| `production_staff` | Denied (`FORBIDDEN` server-side & PostgreSQL `42501`) | Denied (`FORBIDDEN` server-side & PostgreSQL `42501`) | Allowed (read-only) |
| `cashier` | Denied | Denied | Denied |
| `anon` / Inactive | Denied (`REVOKE EXECUTE` + `42501`) | Denied (`REVOKE EXECUTE` + `42501`) | Denied |

- Client-submitted stock balances and cost totals are never trusted; balances are read under row-level lock and costs are computed authoritatively in PostgreSQL `NUMERIC`.
- `SUPABASE_SERVICE_ROLE_KEY` is never used.

## Architecture

- **Migration:** `supabase/migrations/20261130000006_ingredient_stock_intake_and_adjustment_rpcs.sql`
- **pgTAP Tests:** `supabase/tests/04_stock_intake_and_adjustment.test.sql`
- **Validation:** `src/lib/validations/stock.ts`
- **Service (`server-only`):** `src/services/stock.ts`
- **Server Actions (`"use server"`):** `src/app/actions/stock.ts`
- **UI Modals:** `src/components/ingredients/StockIntakeModal.tsx`, `src/components/ingredients/StockAdjustmentModal.tsx`, integrated into `src/components/ingredients/IngredientsManager.tsx`
