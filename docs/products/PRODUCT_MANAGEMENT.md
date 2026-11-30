# StockWise — Product Management (Phase 3D)

## Module Overview

Phase 3D implements finished bakery **Product Management** at `/products`, backed by the existing `public.products` table and `public.v_product_stock_quantities` operational view created in Phase 2A, together with Phase 2B's server-verified authentication and RBAC.

No database migrations were required because `public.products` already defines all required catalog columns, constraints, triggers, grants, and RLS policies.

## Product Fields & Schema Alignment

| Field | PostgreSQL Column & Constraint | Validation Rule |
|---|---|---|
| Product ID | `id uuid PRIMARY KEY DEFAULT gen_random_uuid()` | Valid UUID |
| Product Code / SKU | `code text NOT NULL UNIQUE` (`^[A-Z0-9][A-Z0-9_-]{1,31}$`) | Normalized uppercase, 2–32 chars |
| Product Name | `name text NOT NULL` (1–120 non-blank chars) | Trimmed, 1–120 chars |
| Description | `description text NULL` (`<= 500` chars) | Optional, trimmed, max 500 chars |
| Selling Price (IDR) | `selling_price numeric(16, 2) NOT NULL CHECK (selling_price > 0)` + finite check | Finite, strictly `> 0`, up to 2 decimal places |
| Min Stock Threshold | `min_stock_threshold integer NOT NULL DEFAULT 0 CHECK (min_stock_threshold >= 0)` | Whole integer `>= 0`, defaults to `0` |
| Active Status | `is_active boolean NOT NULL DEFAULT true` | Soft-deactivation flag |
| Timestamps | `created_at`, `updated_at` (`timestamptz`) | `updated_at` maintained by `trg_products_set_updated_at` |

- **Automatic stock balance initialization:** `trg_products_init_balance` automatically initializes a zero-balance row in `public.product_stock_balances` on every product insert.
- **Operational finished-stock display:** `listProducts()` reads integer `quantity_on_hand` from `public.v_product_stock_quantities` (`security_invoker = true`), excluding sensitive cost valuation (`total_value`).
- **Soft deactivation only:** `DELETE` is intentionally ungranted on `public.products` and all dependent tables (`recipe_items`, `product_stock_balances`, `product_movements`, `production_batches`, `sale_items`) enforce `ON DELETE RESTRICT`.

## Role-Based Access Control

| Role | View Products (`/products`) | Create / Edit / Deactivate / Reactivate |
|---|---|---|
| `owner` | All products (active & inactive) | Allowed (Server Action + Service + RLS) |
| `production_staff` | Read-only (active & inactive) | Denied (`FORBIDDEN` server-side & RLS) |
| `cashier` | Read-only (**active products only** via RLS `products_select_by_role`) | Denied (`FORBIDDEN` server-side & RLS) |
| Unauthenticated / Inactive | Redirected (`/login` or `/access-unavailable`) | Denied |

- All queries and mutations use `createSupabaseServerClient()` under PostgreSQL RLS — never `service_role`.

## Architecture

- **Validation:** `src/lib/validations/products.ts`
- **Server Service (`server-only`):** `src/services/products.ts`
- **Server Actions (`"use server"`):** `src/app/actions/products.ts`
- **Route (`<Suspense>`-wrapped Server Component):** `src/app/(app)/products/page.tsx`
- **Client UI:** `src/components/products/ProductsManager.tsx`, `ProductFormModal.tsx`, `ProductStatusDialog.tsx`

## Testing

- `tests/unit/products-validation.test.ts` — Validates code, name, optional description, strictly positive IDR selling price (`> 0`, rejecting `0`, negatives, `NaN`, `Infinity`, >2 decimals), integer min threshold, and UUIDs.
- `tests/unit/products-service-and-actions.test.ts` — Verifies `listProducts`, `createProduct`, `updateProduct`, `setProductActiveStatus`, Server Actions, RBAC enforcement across `owner` / `production_staff` / `cashier` / unauthenticated, duplicate code (`23505`), and `/products` revalidation.

## Limitations & Future Integration

- **Out of scope for Phase 3D:** Recipe management (`recipe_items`), production batch recording, finished-stock deductions, POS sales transactions, and financial reporting.
- **Future integration:** Active products (`is_active = true`) will be linked to raw ingredients in Recipe Management, produced via atomic `confirm_production`, and sold via atomic `complete_sale` where historical `unit_price_snapshot` values are preserved immutably even if `products.selling_price` is later updated.
