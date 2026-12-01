# StockWise — Production Management (Phase 3F)

## Overview

Phase 3F implements atomic **Production Management** at `/production`, connecting finished bakery products, active batch recipes, raw ingredient stock balances, finished-product stock balances, and immutable movement ledgers.

Both active **Owner** and active **Production Staff** can record production batches and inspect operational production history; **Cashiers** and unauthenticated/inactive users are denied access at route, service, Server Action, RLS, and RPC boundaries.

## Recipe Batch Scaling Convention

Each active product recipe (`public.recipe_items`) defines:
- `batch_output_quantity` (`integer > 0`): finished pieces produced per 1 batch.
- `quantity_required` (`numeric(14,3) > 0`): raw ingredient quantity per 1 batch in the ingredient's canonical base unit (`g`, `ml`, or `pcs`).

When recording `p_batch_count` batches (`integer > 0`):
- `quantity_produced = p_batch_count × batch_output_quantity` (exact integer)
- `consumed_quantity = p_batch_count × quantity_required` (exact PostgreSQL `numeric(14,3)`)

## Database RPC Architecture (`public.confirm_production`)

Introduced in Migration 8 (`supabase/migrations/20261201000008_confirm_production_rpc.sql`), `public.confirm_production(p_product_id, p_batch_count, p_idempotency_key, p_notes)` executes atomically in a single transaction:

1. **Authorization:** Enforces `public.has_active_role(ARRAY['owner', 'production_staff']::public.user_role[])` (`42501`).
2. **Input Validation:** Validates product UUID, positive integer `p_batch_count`, `p_idempotency_key` (`8..128` chars), and optional `p_notes` (`<= 500` chars).
3. **Deterministic Locking:** Locks `public.products` (`FOR UPDATE`), checks idempotency, locks all required `public.ingredient_stock_balances` in `ORDER BY ingredient_id ASC FOR UPDATE` order (preventing deadlocks), and locks `public.product_stock_balances` (`FOR UPDATE`).
4. **Pre-Mutation Validation:** Verifies product is active, recipe exists and is active, all recipe ingredients are active, and every ingredient has `quantity_on_hand >= required_qty`. Any failure rolls back with zero partial deductions.
5. **Weighted-Average Costing & Zero-Stock Residual Absorption:** Computes exact PostgreSQL `NUMERIC` weighted-average unit cost per ingredient. When an ingredient balance reaches `0.000`, all remaining `total_value` is absorbed (`value_after = 0.00`) to preserve exact conservation of value and satisfy `chk_ingredient_balances_zero_stock_zero_value`.
6. **Atomic Ledger & Balance Updates:**
   - Inserts `public.production_batches` with server-generated `reference_code` (`PRD-YYYYMMDD-<12-hex-chars>`).
   - Inserts `public.production_consumptions`.
   - Deducts `public.ingredient_stock_balances` and appends `public.ingredient_movements` (`movement_type = 'production_consumption'`, `reference_type = 'production_batch'`, `reference_id = batch_id`).
   - Increments `public.product_stock_balances` and appends `public.product_movements` (`movement_type = 'production_output'`, `reference_type = 'production_batch'`, `reference_id = batch_id`).
7. **Operational-Only Return:** Returns `batch_id`, `reference_code`, `product_id`, `quantity_produced`, `produced_by`, `notes`, `produced_at`, and `was_duplicate` — never financial cost columns.

## Idempotency & Concurrency

- Client generates an idempotency key per pending production request and reuses it on retry of the same request; a new key is generated only when product or batch count changes or a new modal opens.
- Database enforces `uq_production_batches_idempotency_key`: valid replays return `was_duplicate = true` without double-deducting stock; conflicting reuse (different product or batch count) raises SQLSTATE `23505`.

## Financial Data Isolation

- `confirm_production`, `listProducibleProducts()`, `listProductionHistory()`, `getProductionBatchDetail()`, `recordProductionBatchAction()`, and all `/production` UI components strictly exclude `total_ingredient_cost`, `unit_cost_snapshot`, `total_cost`, `value_before`, `value_after`, and `total_value`.
- Historical production costs remain persisted internally in PostgreSQL and accessible only to active Owners via `get_owner_production_batches()` and `get_owner_production_consumptions()`.

## Application Architecture

- **Validation:** `src/lib/validations/production.ts`
- **Server Service (`server-only`):** `src/services/production.ts`
- **Server Actions (`"use server"`):** `src/app/actions/production.ts` (revalidates `/production`, `/ingredients`, `/ingredients/movements`, `/products`)
- **Route (`<Suspense>`-wrapped Server Component):** `src/app/(app)/production/page.tsx`
- **Client UI:** `src/components/production/ProductionManager.tsx`, `RecordProductionModal.tsx`, `ProductionBatchDetailModal.tsx`

## Testing

- **pgTAP Suite 6 (`supabase/tests/06_production_management.test.sql`):** 30 assertions covering privileges, financial isolation, RBAC, scaling, atomic updates, rollback on insufficient stock, zero-stock residual absorption, and idempotency.
- **Vitest (`tests/unit/production-validation.test.ts` & `production-service-and-actions.test.ts`):** Validation, advisory preview math, operational-only filtering, RPC integration, error mapping, RBAC, and route revalidation.

## Operational Limitations

- Production batches are immutable once confirmed (corrections require explicit stock adjustments).
- Finished-product sales/POS deductions and financial profit reporting are deferred to Phase 4.
