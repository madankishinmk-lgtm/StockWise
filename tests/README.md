# StockWise — Automated Test Suite Guide

StockWise uses **Vitest** for TypeScript application testing and **pgTAP** (`supabase/tests/`) for PostgreSQL database regression testing.

## Directory Layout

- `tests/unit/` — Deterministic unit and mocked server-boundary tests executed by `npm test` (and in GitHub Actions CI without Supabase credentials).
  - `rbac-and-validation.test.ts` — Pure unit tests for login validation, open-redirect sanitization, profile/status/role validation, RBAC route matrix, financial data gating, sidebar filtering, and env fail-closed behavior.
  - `auth-server-and-actions.test.ts` — Mocked server-boundary tests for `signInAction`, `signOutAction`, `getAuthContext`, `requireActiveProfile`, `requireRouteAccess`, `assertAllowedRoles`, and `handleAuthProxy`.
  - `supabase-server-client.test.ts` — Unit tests for `createSupabaseServerClient()` verifying `connection()` prerender protection.
  - `ingredients-validation.test.ts` — Pure unit tests for ingredient code, name, canonical base unit (`g`, `ml`, `pcs`), finite non-negative `min_stock_threshold`, and UUID validation.
  - `ingredients-service-and-actions.test.ts` — Mocked server-boundary tests for `listIngredients`, `createIngredient`, `updateIngredient`, `setIngredientActiveStatus`, and ingredient Server Actions (covering RBAC enforcement, duplicate code `23505`, locked `base_unit` `23000`, soft deactivation/reactivation, and error handling).
  - `stock-validation.test.ts` — Pure unit tests for Stock Intake and Stock Adjustment validation (zero/negative/NaN/Infinity rejection, decimal precision, mandatory adjustment reason, UUID checks, and preview helpers).
  - `stock-service-and-actions.test.ts` — Mocked server-boundary tests for `recordIngredientStockIntake`, `recordIngredientStockAdjustment`, and stock Server Actions (covering Owner-only RBAC, idempotent replay, insufficient stock `22023`, inactive ingredient, duplicate key conflicts, and `/ingredients` revalidation).
  - `movements-validation.test.ts` — Pure unit tests for `/ingredients/movements` RBAC inheritance, search/filter/date/pagination validation, and structured `Supplier:`/`Reason:` note parsing.
  - `movements-service.test.ts` — Mocked server-boundary tests for `listIngredientMovements` covering Owner/Production Staff authorization, Cashier denial, operational-only projection, search short-circuiting, stable sorting (`moved_at DESC, id DESC`), bounded `.range()`, and fail-closed error handling.
  - `products-validation.test.ts` — Pure unit tests for product code, name, optional description, strictly positive IDR selling price (`> 0`), integer min stock threshold, and UUID validation.
  - `products-service-and-actions.test.ts` — Mocked server-boundary tests for `listProducts`, `createProduct`, `updateProduct`, `setProductActiveStatus`, and product Server Actions (covering Owner CRUD vs Production Staff & Cashier read-only RBAC, duplicate code `23505`, soft deactivation/reactivation, and `/products` revalidation).
  - `recipes-validation.test.ts` — Pure unit tests for recipe batch output quantity, empty recipe rejection, duplicate ingredient rejection, positive finite decimal quantities, and UUID validation.
  - `recipes-service-and-actions.test.ts` — Mocked server-boundary tests for `listRecipes`, `saveProductRecipe`, `setRecipeActiveStatus`, and recipe Server Actions (covering Owner CRUD, Production Staff read-only, Cashier denial, duplicate recipe `23505`, inactive ingredient `22023`, and `/recipes` revalidation).
  - `production-validation.test.ts` — Pure unit tests for production batch recording inputs, batch count/idempotency/notes bounds, history pagination, and advisory ingredient preview scaling.
  - `production-service-and-actions.test.ts` — Mocked server-boundary tests for `listProducibleProducts`, `listProductionHistory`, `getProductionBatchDetail`, `recordProductionBatch`, and `recordProductionBatchAction` (covering Owner & Production Staff access, Cashier denial, financial column isolation, insufficient stock `22023`, idempotent replay, and multi-route revalidation).
  - `sales-validation.test.ts` — Pure unit tests for POS cart validation, duplicate item rejection, quantity/idempotency/notes bounds, history pagination, and advisory cart totals.
  - `sales-service-and-actions.test.ts` — Mocked server-boundary tests for `listSellableProducts`, `listSalesHistory`, `getSaleDetail`, `recordSale`, and `completeSaleAction` (covering Owner & Cashier access, Production Staff denial, zero COGS exposure, insufficient stock `22023`, idempotent replay, and `/sales` + `/products` revalidation).
- `tests/integration/` — Local Docker Supabase integration tests executed manually via `npm run test:integration` (strictly limited to `127.0.0.1` / `localhost`).
  - `supabase-auth-rbac.integration.test.ts` — End-to-end Supabase Auth + PostgreSQL RLS + `get_owner_sales()` verification using ephemeral fictional `*@stockwise.local.test` accounts cleaned up after each run.
- `supabase/tests/` — PostgreSQL pgTAP regression suites executed via `npx supabase test db` (379 TAP assertions across 7 suites, including `07_sales_pos.test.sql`).

## Commands

```bash
# Run deterministic unit & mocked server tests (CI command)
npm test

# Run local Supabase Auth + RLS integration tests (requires local Docker stack)
npm run test:integration

# Run PostgreSQL pgTAP database regression suites (requires local Docker stack)
npx supabase test db
```
