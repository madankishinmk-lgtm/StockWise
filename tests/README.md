# StockWise — Automated Test Suite Guide

StockWise uses **Vitest** for TypeScript application testing and **pgTAP** (`supabase/tests/`) for PostgreSQL database regression testing.

## Directory Layout

- `tests/unit/` — Deterministic unit and mocked server-boundary tests executed by `npm test` (and in GitHub Actions CI without Supabase credentials).
  - `rbac-and-validation.test.ts` — Pure unit tests for login validation, open-redirect sanitization, profile/status/role validation, RBAC route matrix, financial data gating, sidebar filtering, and env fail-closed behavior.
  - `auth-server-and-actions.test.ts` — Mocked server-boundary tests for `signInAction`, `signOutAction`, `getAuthContext`, `requireActiveProfile`, `requireRouteAccess`, `assertAllowedRoles`, and `handleAuthProxy`.
  - `supabase-server-client.test.ts` — Unit tests for `createSupabaseServerClient()` verifying `connection()` prerender protection.
  - `ingredients-validation.test.ts` — Pure unit tests for ingredient code, name, canonical base unit (`g`, `ml`, `pcs`), finite non-negative `min_stock_threshold`, and UUID validation.
  - `ingredients-service-and-actions.test.ts` — Mocked server-boundary tests for `listIngredients`, `createIngredient`, `updateIngredient`, `setIngredientActiveStatus`, and ingredient Server Actions (covering RBAC enforcement, duplicate code `23505`, locked `base_unit` `23000`, soft deactivation/reactivation, and error handling).
- `tests/integration/` — Local Docker Supabase integration tests executed manually via `npm run test:integration` (strictly limited to `127.0.0.1` / `localhost`).
  - `supabase-auth-rbac.integration.test.ts` — End-to-end Supabase Auth + PostgreSQL RLS + `get_owner_sales()` verification using ephemeral fictional `*@stockwise.local.test` accounts cleaned up after each run.
- `supabase/tests/` — PostgreSQL pgTAP regression suites executed via `npx supabase test db` (271 TAP assertions across 3 suites).

## Commands

```bash
# Run deterministic unit & mocked server tests (CI command)
npm test

# Run local Supabase Auth + RLS integration tests (requires local Docker stack)
npm run test:integration

# Run PostgreSQL pgTAP database regression suites (requires local Docker stack)
npx supabase test db
```
