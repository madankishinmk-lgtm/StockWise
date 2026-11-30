# StockWise — Ingredient Movement History (Phase 3C)

## Overview

Phase 3C provides a strictly read-only **Ingredient Movement History** interface at `/ingredients/movements`, integrated with the existing `/ingredients` module. Authorized users (`owner` and `production_staff`) can inspect historical raw ingredient stock movements with server-side search, filtering, and bounded pagination.

No database migrations were required because `public.v_ingredient_movements_operational` (`security_invoker = true`) and `public.ingredients` already expose all required operational columns under PostgreSQL RLS.

## Data Source & Financial Isolation

- **Primary View:** `public.v_ingredient_movements_operational` (`security_invoker = true`)
  - Columns projected: `id`, `ingredient_id`, `movement_type`, `quantity_change`, `quantity_before`, `quantity_after`, `reference_type`, `reference_id`, `performed_by`, `notes`, `moved_at`.
  - Financial columns (`unit_cost_snapshot`, `value_change`, `value_before`, `value_after`) are excluded from the view and revoked from `authenticated` at the column level.
- **Ingredient Metadata:** Joined in the server service against `public.ingredients` (`id`, `code`, `name`, `base_unit`, `is_active`) under RLS.
- **Structured Audit Notes:** `parseMovementNotes()` extracts `Supplier:` (on `stock_in`) and `Reason:` (on `adjustment_in` / `adjustment_out`) prefixes stored by Phase 3B RPCs without fabricating values when absent.
- **Supported Movement Types (`public.ingredient_movement_type`):**
  - `stock_in` — Stock Intake (incoming)
  - `adjustment_in` — Manual Adjustment (Increase) (incoming)
  - `adjustment_out` — Manual Adjustment (Decrease) (outgoing)
  - `production_consumption` — Production Consumption (outgoing)

## Filtering & Bounded Pagination

- **URL Search Parameters:** `?q=&ingredient=&type=&from=&to=&page=`
- **Validation:** `src/lib/validations/movements.ts` validates search query length (<= 100 chars), ingredient UUID, movement type enum, calendar-valid `YYYY-MM-DD` date range (`from <= to`), positive integer `page`, and bounded `pageSize` (default 20, max 50).
- **Safe Text Search:** `q` matches ingredient `name` or `code` case-insensitively against the authorized ingredient catalog to resolve matching `ingredient_id`s; zero matches short-circuit cleanly without querying the movement view.
- **Stable Sorting:** `ORDER BY moved_at DESC, id DESC` with `.range(offset, offset + pageSize - 1)` and `{ count: "exact" }`.

## Security & RBAC

| Role | `/ingredients/movements` Route | `listIngredientMovements()` Service | Database RLS |
|---|---|---|---|
| `owner` | Allowed | Allowed | Allowed (`v_ingredient_movements_operational`) |
| `production_staff` | Allowed | Allowed | Allowed (`v_ingredient_movements_operational`) |
| `cashier` | Denied (`AccessDeniedState`) | Denied (`FORBIDDEN`) | Denied |
| Unauthenticated / Inactive | Redirected (`/login` or `/access-unavailable`) | Denied | Denied |

- Uses the authenticated Supabase SSR client (`createSupabaseServerClient()`) only; never uses `service_role`.
- Strictly read-only: exposes no edit or delete controls and respects the append-only ledger immutability trigger on `public.ingredient_movements`.

## Architecture

- **Validation & Parsing:** `src/lib/validations/movements.ts`
- **Server Service (`server-only`):** `src/services/movements.ts`
- **Route (`<Suspense>`-wrapped Server Component):** `src/app/(app)/ingredients/movements/page.tsx`
- **Client UI:** `src/components/ingredients/IngredientMovementHistory.tsx`
- **Integration Link:** Added `"Movement History"` button on `src/components/ingredients/IngredientsManager.tsx`

## Testing

- `tests/unit/movements-validation.test.ts` — Route RBAC inheritance, filter/date/pagination validation, and structured note parsing.
- `tests/unit/movements-service.test.ts` — Mocked server-boundary tests for Owner/Production Staff authorization, Cashier denial, operational-only projection, search short-circuiting, stable sorting (`moved_at DESC, id DESC`), bounded `.range()`, and fail-closed error handling.
