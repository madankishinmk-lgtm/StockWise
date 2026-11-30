# StockWise — Ingredient Management (Phase 3A)

## Overview

Phase 3A implements raw ingredient master data management on `/ingredients` using the authoritative `public.ingredients` PostgreSQL schema and `public.v_ingredient_stock_quantities` operational view created in Phase 2A, combined with the server-verified authentication and RBAC layer from Phase 2B.

No database migrations were required because `public.ingredients` already defines all required master data columns, constraints, triggers, grants, and RLS policies.

## Schema Alignment

| Column | PostgreSQL Type & Constraint | Notes |
|---|---|---|
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` | Immutable ingredient identifier |
| `code` | `text NOT NULL UNIQUE` (`^[A-Z0-9][A-Z0-9_-]{1,31}$`) | Normalized uppercase SKU/code |
| `name` | `text NOT NULL` (1–120 non-blank chars) | Ingredient display name |
| `base_unit` | `public.base_unit NOT NULL` (`'g' \| 'ml' \| 'pcs'`) | Canonical base unit; guarded by `trg_ingredients_guard_base_unit` once stock, recipes, or movements exist |
| `min_stock_threshold` | `numeric(14, 3) NOT NULL DEFAULT 0` (`>= 0`, finite) | Low-stock threshold in `base_unit` |
| `is_active` | `boolean NOT NULL DEFAULT true` | Soft-deactivation flag |
| `created_at` / `updated_at` | `timestamptz NOT NULL DEFAULT now()` | `updated_at` maintained by `trg_ingredients_set_updated_at` |

- **Automatic stock balance initialization:** `trg_ingredients_init_balance` automatically creates a zero-balance row in `public.ingredient_stock_balances` on every insert.
- **Operational stock display:** `listIngredients()` reads `quantity_on_hand` from `public.v_ingredient_stock_quantities` (`security_invoker = true`), which excludes financial `total_value` and unit cost fields.
- **Soft deactivation only:** `DELETE` is intentionally not granted on `public.ingredients` and all dependent tables use `ON DELETE RESTRICT`. Ingredients are soft-deactivated (`is_active = false`) and can be reactivated (`is_active = true`) without risking historical balances, recipes, movements, or production consumption records.

## Role-Based Access Control

| Role | `/ingredients` Route | List / Search / Filter | Create / Edit / Deactivate / Reactivate |
|---|---|---|---|
| `owner` | Allowed | Allowed (Server + RLS) | Allowed (Server + RLS) |
| `production_staff` | Allowed (Read-Only) | Allowed (Server + RLS) | Denied (`FORBIDDEN` server-side & RLS) |
| `cashier` | Denied (`AccessDeniedState`) | Denied (`FORBIDDEN` server-side & RLS) | Denied (`FORBIDDEN` server-side & RLS) |
| Unauthenticated / Inactive | Redirected (`/login` or `/access-unavailable`) | Denied | Denied |

All CRUD operations run through the authenticated user's Supabase SSR client (`createSupabaseServerClient()`) under PostgreSQL RLS — never `service_role`.

## Architecture

- **Validation:** `src/lib/validations/ingredients.ts`
- **Server Service:** `src/services/ingredients.ts` (`server-only`)
- **Server Actions:** `src/app/actions/ingredients.ts` (`"use server"`)
- **Route:** `src/app/(app)/ingredients/page.tsx` (`<Suspense>`-wrapped Server Component)
- **Client UI:** `src/components/ingredients/IngredientsManager.tsx`, `IngredientFormModal.tsx`, `IngredientStatusDialog.tsx`

## Out of Scope (Deferred to Phase 3B+)

- Stock intake / replenishment, stock adjustments, and stock movement history.
- Recipe management, product management, production batch recording, and sales/POS.
- Ingredient categories or free-form descriptions (not part of the authoritative `public.ingredients` schema).
