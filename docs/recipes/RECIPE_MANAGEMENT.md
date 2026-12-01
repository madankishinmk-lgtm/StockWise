# StockWise — Recipe Management (Phase 3E)

## Overview

Phase 3E implements **Recipe Management** at `/recipes`, enabling the Bakery Owner to define, view, edit, and safely deactivate/reactivate batch recipes connecting finished bakery products to raw ingredients in canonical base units (`g`, `ml`, `pcs`), while giving Production Staff read-only visibility and denying Cashiers access.

## Recipe Structure & Batch Output

Each product may have **at most one recipe** (grouped by `product_id` in `public.recipe_items`), consisting of:
- One finished product (`product_id` referencing `public.products`)
- A strictly positive integer `batch_output_quantity` (pieces produced per batch, e.g., `10 pcs`)
- One or more unique raw ingredients (`ingredient_id` referencing `public.ingredients`, enforced by `uq_recipe_items_product_ingredient`)
- Positive finite `quantity_required` (`numeric(14,3) > 0`) expressed in each ingredient's canonical base unit (`g`, `ml`, or `pcs`)
- Soft activation status (`is_active`) synchronized across all lines of the product's recipe

## Database Migration (`20261130000007_recipe_batch_output_status_and_rpcs.sql`)

Extends `public.recipe_items` without breaking the 12-table architecture or any existing pgTAP assertions:

1. **Columns & Constraints:**
   - `batch_output_quantity integer NOT NULL DEFAULT 1 CHECK (batch_output_quantity > 0)`
   - `is_active boolean NOT NULL DEFAULT true`
   - Index `idx_recipe_items_product_active` on `(product_id, is_active)`
2. **`public.save_product_recipe(p_product_id, p_batch_output_quantity, p_items, p_mode)`:**
   - `SECURITY DEFINER`, `SET search_path = ''`, internal `public.is_active_owner()` guard (`42501`).
   - Locks parent `public.products` row (`FOR UPDATE`) to serialize concurrent edits.
   - Validates positive batch output, non-empty ingredient list, unique ingredients, finite positive quantities (`<= 3` decimals), active product on create, no conflicting existing recipe on create (`23505`), and active ingredients on create/addition (`22023`).
   - Atomically synchronizes `recipe_items` for `p_product_id` (updates existing, inserts added, deletes removed) in one transaction.
3. **`public.set_product_recipe_active_status(p_product_id, p_is_active)`:**
   - Owner-only atomic soft deactivation / reactivation without hard-deleting recipe rows.
4. **Grants:** `REVOKE ALL` from `PUBLIC` and `anon`; `GRANT EXECUTE` to `authenticated` and `service_role`.

## Validation Rules

Enforced both client-side and server-side (`src/lib/validations/recipes.ts`) and independently in PostgreSQL:
- `product_id` and `ingredient_id` must be valid UUIDs.
- `batch_output_quantity` must be a whole integer `> 0`.
- At least one ingredient line is required; duplicate `ingredient_id` entries are rejected.
- `quantity_required` must be a finite positive decimal with up to 3 decimal places (`NaN`, `Infinity`, `0`, negatives, and scientific notation are rejected).
- Inactive products cannot receive new recipes; inactive ingredients cannot be newly added.

## Role-Based Access Control & RLS

| Role | `/recipes` Route | View Catalog & Details | Create / Edit / Deactivate / Reactivate |
|---|---|---|---|
| `owner` | Allowed | Allowed (Server + RLS) | Allowed (Server Action + Service + RPC) |
| `production_staff` | Allowed (Read-Only) | Allowed (Server + RLS) | Denied (`FORBIDDEN` server-side & PostgreSQL `42501`) |
| `cashier` | Denied (`AccessDeniedState`) | Denied (`FORBIDDEN` & RLS 0 rows) | Denied |
| Unauthenticated / Inactive | Redirected (`/login` or `/access-unavailable`) | Denied | Denied |

- Uses authenticated Supabase SSR client (`createSupabaseServerClient()`) only; never uses `service_role`.
- No ingredient financial valuation or unit cost data is queried or displayed.

## Architecture

- **Migration:** `supabase/migrations/20261130000007_recipe_batch_output_status_and_rpcs.sql`
- **pgTAP Suite:** `supabase/tests/05_recipe_management.test.sql`
- **Validation:** `src/lib/validations/recipes.ts`
- **Server Service (`server-only`):** `src/services/recipes.ts`
- **Server Actions (`"use server"`):** `src/app/actions/recipes.ts`
- **Route (`<Suspense>`-wrapped Server Component):** `src/app/(app)/recipes/page.tsx`
- **Client UI:** `src/components/recipes/RecipesManager.tsx`, `RecipeDetailModal.tsx`, `RecipeFormModal.tsx`, `RecipeStatusDialog.tsx`

## Known Limitations & Future Phases

- Production batch execution (`confirm_production`), automatic ingredient stock deduction, finished-product stock increment, and historical production cost snapshots are intentionally deferred to Phase 3F+.
- Deactivated recipes remain preserved for reference and will be excluded from new production batch selection in the production phase.
