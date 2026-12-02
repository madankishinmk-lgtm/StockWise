# StockWise — Sales / POS (Phase 4)

## Overview

Phase 4 implements atomic **Sales / Point of Sale (POS)** at `/sales`, allowing active **Owners** and **Cashiers** to execute multi-item bakery sales, atomically deduct finished-product stock (without ever touching raw ingredient inventory), inspect operational sales history, and print clean operational receipts.

## Architecture & Transaction Lifecycle

- **Cart (Client-Side):** Built in memory on `/sales` (`SalesManager.tsx`); no mutable "pending sale" records are written to PostgreSQL.
- **Checkout (`completeSaleAction` → `recordSale` → `public.complete_sale`):**
  1. Validates cart items, UUIDs, positive integer quantities, idempotency key (`8..128` chars), and optional notes (`<= 500` chars).
  2. Authorizes `owner` or `cashier` at Route (`requireRouteAccess("/sales")`), Service (`assertAllowedRoles(["owner", "cashier"])`), and PostgreSQL RPC (`public.has_active_role(ARRAY['owner', 'cashier']::public.user_role[])`) boundaries.
  3. Locks all target `public.products` and `public.product_stock_balances` rows in deterministic `ORDER BY id / product_id ASC FOR UPDATE` order to prevent deadlocks and concurrent overselling.
  4. Resolves idempotency against `public.sales.idempotency_key` (`was_duplicate = true` on valid replay; SQLSTATE `23505` on conflicting cart reuse).
  5. Reads authoritative `products.selling_price` directly from PostgreSQL (never trusting client prices or totals; unexpected fields in `p_items` are rejected with `22023`).
  6. Validates every product is active with sufficient finished stock before mutating any row (zero partial deductions on failure).
  7. Computes exact PostgreSQL `NUMERIC` revenue (`round(qty * selling_price, 2)`) and weighted-average COGS with zero-stock-zero-value residual absorption.
  8. Atomically inserts `public.sales` (with server-generated `SAL-YYYYMMDD-<12-hex-chars>` reference code), inserts `public.sale_items`, deducts `public.product_stock_balances`, and appends `public.product_movements` (`movement_type = 'sale_deduction'`, `reference_type = 'sale'`, `reference_id = sale_id`).
  9. Returns strictly operational fields (`sale_id`, `reference_code`, `sold_by`, `total_revenue`, `notes`, `sold_at`, `was_duplicate`).
  10. Revalidates `/sales` and `/products`.

## Role-Based Access Control & Financial Isolation

| Role | `/sales` POS | `complete_sale(...)` | `v_sales_operational` / History | `get_owner_sales()` / COGS |
|---|---|---|---|---|
| `owner` | Allowed | Allowed | All sales (operational) | Allowed (Owner financial reports) |
| `cashier` | Allowed | Allowed | **Own sales only** (`sold_by = auth.uid()` via RLS) | **Denied (`42501`)** |
| `production_staff` | Denied (`AccessDeniedState`) | Denied (`42501`) | 0 rows (RLS) | Denied (`42501`) |
| `anon` / Inactive | Redirected | Denied (`REVOKE EXECUTE` + `42501`) | Denied | Denied |

- Zero COGS, unit cost, or inventory valuation fields are exposed in `complete_sale`, `v_sales_operational`, `v_sale_items_operational`, `src/services/sales.ts`, `src/app/actions/sales.ts`, or `/sales` UI / printable receipts.
- All database access uses `createSupabaseServerClient()` under PostgreSQL RLS — never `service_role`.

## Idempotency Key Lifecycle

- Generated per logical cart checkout (`sale-<uuid>`).
- Preserved across retries of the same pending cart (e.g., network retry).
- Regenerated whenever cart items or quantities change, when the cart is cleared, or after a successful sale.

## Files & Components

- **Migration 9:** `supabase/migrations/20261201000009_complete_sale_rpc.sql`
- **pgTAP Suite 7:** `supabase/tests/07_sales_pos.test.sql` (32 assertions)
- **Validation:** `src/lib/validations/sales.ts`
- **Service (`server-only`):** `src/services/sales.ts`
- **Server Action (`"use server"`):** `src/app/actions/sales.ts`
- **Route:** `src/app/(app)/sales/page.tsx`
- **UI:** `src/components/sales/SalesManager.tsx`, `src/components/sales/SaleReceiptModal.tsx`

## Known Limitations & Future Extensions

- Completed sales are immutable (`trg_sales_immutable`, `trg_sale_items_immutable`). Formal post-sale void/refund workflows (via append-only compensating adjustments), payment gateway integrations, discounts, and Owner financial dashboards/charts are deferred to subsequent phases.
