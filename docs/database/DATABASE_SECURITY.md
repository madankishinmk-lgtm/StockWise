# StockWise — Database Security Architecture

This document details StockWise's defense-in-depth PostgreSQL security model implemented across `20261125000003_security_helpers_rls_and_grants.sql`, `20261125000004_database_integrity_hardening.sql`, and `20261125000005_security_advisor_hardening.sql`.

---

## 1. Hosted & Local Supabase Security Posture

The StockWise Supabase project is configured with:
- **Enable Data API:** Enabled
- **Grant API access to new tables automatically:** Disabled (`auto_expose_new_tables: false` in `supabase/config.jsonc`)
- **Enable RLS on new tables automatically:** Enabled
- **Public self-registration:** Disabled (`enable_signup: false` in `supabase/config.jsonc`)

Migrations do **not** rely solely on dashboard defaults: Migration 3 explicitly executes `REVOKE ALL ... FROM PUBLIC, anon, authenticated`, enables RLS on all 12 application tables, and grants only the minimum required table/column/function privileges.

---

## 2. Role Access Matrix

| Table / Interface | `anon` | Inactive User | `cashier` (active) | `production_staff` (active) | `owner` (active) |
|---|---|---|---|---|---|
| `profiles` | Denied | Denied (0 rows) | `SELECT` own active row; `UPDATE(full_name)` own row only | `SELECT` own active row; `UPDATE(full_name)` own row only | `SELECT` all rows; `UPDATE(full_name)` own row only (staff role/status admin deferred to Phase 2B server workflow) |
| `ingredients` | Denied | Denied | Denied (0 rows) | `SELECT` | `SELECT`, `INSERT`, `UPDATE` (no `DELETE`) |
| `products` | Denied | Denied | `SELECT` active products only (`is_active = true`) | `SELECT` | `SELECT`, `INSERT`, `UPDATE` (no `DELETE`) |
| `recipe_items` | Denied | Denied | Denied (0 rows) | `SELECT` | `SELECT`, `INSERT`, `UPDATE`, `DELETE` |
| `ingredient_stock_balances` (base) | Denied | Denied | Denied (0 rows; `total_value` revoked) | `SELECT` qty & `updated_at` only (`total_value` revoked); no writes | `SELECT` qty & `updated_at` (`total_value` via owner RPC); no direct writes |
| `product_stock_balances` (base) | Denied | Denied | `SELECT` qty & `updated_at` for active products only (`total_value` revoked); no writes | `SELECT` qty & `updated_at` only (`total_value` revoked); no writes | `SELECT` qty & `updated_at` (`total_value` via owner RPC); no direct writes |
| `ingredient_movements` (base) | Denied | Denied | Denied (0 rows; cost/value columns revoked) | `SELECT` operational columns only; append-only (no writes) | `SELECT` operational columns (costs via owner RPC); append-only (no writes) |
| `product_movements` (base) | Denied | Denied | Denied (0 rows; cost/value columns revoked) | `SELECT` operational columns only; append-only (no writes) | `SELECT` operational columns (costs via owner RPC); append-only (no writes) |
| `production_batches` (base) | Denied | Denied | Denied (0 rows; cost columns revoked) | `SELECT` operational columns only; no direct writes | `SELECT` operational columns (costs via owner RPC); no direct writes |
| `production_consumptions` (base) | Denied | Denied | Denied (0 rows; cost columns revoked) | `SELECT` operational columns only; no direct writes | `SELECT` operational columns (costs via owner RPC); no direct writes |
| `sales` (base) | Denied | Denied | `SELECT` own sales (`sold_by = auth.uid()`) operational columns only (`total_cogs` revoked); no direct writes | Denied (0 rows; `total_cogs` revoked) | `SELECT` all sales operational columns (`total_cogs` via owner RPC); no direct writes |
| `sale_items` (base) | Denied | Denied | `SELECT` items of own sales operational columns only (`unit_cost_snapshot`, `line_cogs` revoked); no direct writes | Denied (0 rows; cost/COGS columns revoked) | `SELECT` all sale items operational columns (COGS via owner RPC); no direct writes |
| `v_*` Operational Views (`security_invoker = true`) | Denied | Denied (0 rows) | Same row scope as base tables; safe wildcard projection without financial columns | Same row scope as base tables; safe wildcard projection without financial columns | Same row scope as base tables; safe wildcard projection without financial columns |
| `get_owner_*()` Financial Functions | Denied (`42501`) | Denied (`42501`) | Denied (`42501`) | Denied (`42501`) | Authorized (`SELECT` valuations, unit costs, COGS, estimated gross profit) |

---

## 3. Sensitive Financial Column Protection

Row Level Security filters **rows**, not **columns**. Because all signed-in Supabase users share the PostgreSQL `authenticated` role, granting `SELECT` on sensitive financial columns to `authenticated` would allow a cashier or production staff member to query those columns directly via PostgREST on any row visible to them.

StockWise enforces column-level confidentiality using three coordinated controls:

1. **PostgreSQL Column-Level `GRANT` Restriction:**
   The following sensitive financial columns are **never granted** to `authenticated` or `anon`:
   - `ingredient_stock_balances.total_value`
   - `product_stock_balances.total_value`
   - `ingredient_movements`: `unit_cost_snapshot`, `value_change`, `value_before`, `value_after`
   - `product_movements`: `unit_cost_snapshot`, `value_change`, `value_before`, `value_after`
   - `production_batches`: `total_ingredient_cost`, `unit_cost_snapshot`
   - `production_consumptions`: `unit_cost_snapshot`, `total_cost`
   - `sales.total_cogs`
   - `sale_items`: `unit_cost_snapshot`, `line_cogs`
   Any attempt by `authenticated` to select these columns directly fails with PostgreSQL `42501` (`permission denied`).

2. **Operational Views with `security_invoker = true`:**
   Eight operational views (`v_ingredient_stock_quantities`, `v_product_stock_quantities`, `v_ingredient_movements_operational`, `v_product_movements_operational`, `v_production_batches_operational`, `v_production_consumptions_operational`, `v_sales_operational`, `v_sale_items_operational`) expose only non-financial columns so PostgREST `select=*` queries work cleanly while inheriting the caller's RLS policies (and avoiding Supabase `security_definer_view` findings).

3. **Owner-Only `SECURITY DEFINER` Financial Functions:**
   Eight read-only functions (`get_owner_ingredient_stock_balances`, `get_owner_product_stock_balances`, `get_owner_ingredient_movements`, `get_owner_product_movements`, `get_owner_production_batches`, `get_owner_production_consumptions`, `get_owner_sales`, `get_owner_sale_items`) validate `public.is_active_owner()` first and raise `42501` for any non-owner or inactive user before returning financial valuations, costs, COGS, or estimated gross profit.

---

## 4. Privilege Escalation & Tampering Prevention

1. **No Self-Registration:** `INSERT` on `public.profiles` is revoked from `anon` and `authenticated`, and `enable_signup` is `false`.
2. **Triple-Layer Role/Status Lock:**
   - **Column privilege:** `authenticated` only holds `UPDATE (full_name)` on `public.profiles` (`id`, `role`, `status` cannot be updated).
   - **RLS policy:** `profiles_update_own_active` restricts updates to `id = auth.uid() AND status = 'active'`.
   - **Trigger guard:** `trg_profiles_guard_sensitive_columns` raises `42501` if `authenticated` or `anon` ever attempts to alter `id`, `role`, or `status`.
3. **Never Trust Client Claims & Deny Orphan Accounts:** RBAC decisions read `public.profiles` via `auth.uid()`, never `user_metadata` or request headers/parameters. Authenticated JWTs without a matching `active` `public.profiles` row receive `NULL` from `get_active_user_role()` and are denied all 12 tables, all 8 operational views, and all financial RPCs.
4. **Canonical `base_unit` Immutability Guard (Migration 4):** `trg_ingredients_guard_base_unit` (`SECURITY DEFINER`, `SET search_path = ''`) rejects changes to `ingredients.base_unit` (`SQLSTATE 23000`) once the ingredient has non-zero stock/value, recipe references, movement history, or production consumption history, while still allowing typo fixes on unused ingredients.
5. **Immutable Ledgers, Historical Transactions & `service_role` Hardening (Migration 4):**
   - **Application-level & `service_role` immutability:**
     - `ingredient_movements` and `product_movements` have `BEFORE UPDATE OR DELETE` trigger `prevent_ledger_mutation()`.
     - `production_batches`, `production_consumptions`, `sales`, and `sale_items` have `BEFORE UPDATE OR DELETE` trigger `prevent_historical_record_mutation()`.
     - `authenticated` has zero write grants on balances, ledgers, production, and sales tables.
     - `service_role` has `TRUNCATE`, `REFERENCES`, and `TRIGGER` revoked on all 12 tables; `UPDATE` and `DELETE` revoked on all 6 immutable ledger/historical tables; and `DELETE` revoked on `profiles`, `ingredients`, `products`, and stock balances. Legitimate `service_role` admin workflows (`profiles` `INSERT`/`UPDATE` for Phase 2B staff management, master data updates, and Phase 3 atomic inserts) remain intact.
   - **Privileged Database Administration vs. Application Immutability:** Application immutability restricts `anon`, `authenticated`, and `service_role` API callers. Emergency schema migrations or audited DBA maintenance still run under the PostgreSQL database owner role (`postgres`), which owns the tables and triggers and is never exposed through client API keys.

---

## 5. `SECURITY DEFINER` Functions Audit

Every `SECURITY DEFINER` function in the schema follows strict PostgreSQL hardening:
- Explicit `SET search_path = ''` (prevents search-path shadowing attacks).
- Fully qualified object references (`public.*`, `auth.uid()`).
- `REVOKE ALL ... FROM PUBLIC, anon`.

| Function | Justification | Execute Grant |
|---|---|---|
| `public.get_active_user_role()` | Reads `public.profiles` for `auth.uid()` without triggering recursive RLS evaluation on `profiles`. | `authenticated`, `service_role` |
| `public.is_active_user()` | Wraps `get_active_user_role() IS NOT NULL` for readable RLS policies. | `authenticated`, `service_role` |
| `public.has_active_role(user_role[])` | Evaluates active role membership cleanly in RLS policies. | `authenticated`, `service_role` |
| `public.is_active_owner()` | Evaluates active owner status for RLS and financial RPC guards. | `authenticated`, `service_role` |
| `public.init_ingredient_stock_balance()` / `init_product_stock_balance()` | Trigger functions creating initial `0`/`0.00` balance rows when owners add master data without granting client `INSERT` on balance tables. | Trigger-internal only (`REVOKE ALL FROM PUBLIC, anon, authenticated`) |
| `public.guard_ingredient_base_unit_change()` | Trigger function inspecting `ingredient_stock_balances` (including revoked `total_value`), `recipe_items`, `ingredient_movements`, and `production_consumptions` to block unsafe `base_unit` changes. | Trigger-internal only (`REVOKE ALL FROM PUBLIC, anon, authenticated`) |
| `public.get_owner_*()` (8 functions) | Returns column-restricted financial/costing data strictly after verifying `public.is_active_owner()`. | `authenticated`, `service_role` (enforced inside function body) |
| `public.rls_auto_enable()` *(hosted Supabase-managed)* | Platform event trigger function automatically enabling RLS on newly created tables (`search_path = pg_catalog`). Migration 5 revokes unnecessary `EXECUTE` from `PUBLIC`, `anon`, and `authenticated` while preserving the function and event trigger. | Owner/superuser event trigger execution only (pending hosted push & rescan) |

---

## 6. Hosted Security Advisor Findings & Intentional Warnings

After applying Migrations 1–4 to hosted Supabase, the Hosted Security Advisor reported **14 `SECURITY DEFINER` function warnings**. An audit of `public` schema `SECURITY DEFINER` functions separated actionable privilege exposure from architecturally required functions:

### 6.1 Actionable Remediation (Migration 5 — Pending Hosted Push)
- **Finding:** The Supabase-managed automatic-RLS event trigger function `public.rls_auto_enable()` (`search_path = pg_catalog`) granted `EXECUTE` to `PUBLIC`, `anon`, and `authenticated` by default.
- **Corrective Action (`20261125000005_security_advisor_hardening.sql`):** Checks whether 0-argument `public.rls_auto_enable()` exists, verifies its return type is `pg_catalog.event_trigger`, and revokes `EXECUTE` from `PUBLIC`, `anon`, and `authenticated` without dropping or modifying the function or event trigger and without swallowing unexpected permission errors.
- **Verification Status:** Applied locally only (gracefully no-ops where `public.rls_auto_enable()` is absent). **Hosted Security Advisor warnings are NOT yet resolved until Migration 5 is pushed to hosted Supabase and the advisor is rescanned.**

### 6.2 Intentionally Retained Security Advisor Warnings (Do Not Weaken)
The following **12 application `SECURITY DEFINER` functions** remain intentionally executable by `authenticated` (with `PUBLIC` and `anon` explicitly revoked, `SET search_path = ''`, and fully qualified object references):

1. **4 Non-Recursive RLS Role Helpers** (`get_active_user_role`, `is_active_user`, `has_active_role`, `is_active_owner`):
   - **Why `SECURITY DEFINER` + `authenticated` `EXECUTE` is required:** RLS policies on `public.profiles` and all dependent business tables execute as the calling `authenticated` role. Converting these to `SECURITY INVOKER` causes infinite RLS recursion (`42P17`) on `public.profiles`; revoking `authenticated` `EXECUTE` breaks all RLS evaluation.
   - **Fail-Closed Guarantees:** Anonymous calls fail (`42501`); missing-profile and `inactive` users resolve to `NULL` / `false`.
2. **8 Owner-Only Financial Accessors** (`get_owner_ingredient_stock_balances`, `get_owner_product_stock_balances`, `get_owner_ingredient_movements`, `get_owner_product_movements`, `get_owner_production_batches`, `get_owner_production_consumptions`, `get_owner_sales`, `get_owner_sale_items`):
   - **Why `SECURITY DEFINER` + `authenticated` `EXECUTE` is required:** Because `owner`, `production_staff`, and `cashier` share the single PostgreSQL `authenticated` role, sensitive financial columns (`total_value`, `unit_cost_snapshot`, `total_cogs`, `line_cogs`, etc.) are revoked from `authenticated` at the column level. Converting these functions to `SECURITY INVOKER` would either fail for active owners or require re-granting sensitive financial columns to `authenticated` (leaking costs/COGS to cashiers and production staff).
   - **Fail-Closed Guarantees:** Every function checks `IF NOT public.is_active_owner() THEN RAISE EXCEPTION ... USING ERRCODE = '42501'; END IF;` before reading any row, denying `anon`, missing-profile, `inactive`, `cashier`, and `production_staff` callers.
3. **3 Trigger-Internal `SECURITY DEFINER` Functions** (`init_ingredient_stock_balance`, `init_product_stock_balance`, `guard_ingredient_base_unit_change`):
   - Already revoke `EXECUTE` from `PUBLIC`, `anon`, and `authenticated` and enforce `SET search_path = ''`.

---

## 7. Future Transaction Security Boundaries

- **Phase 2B (Authentication & User Management):** Server-side Next.js route guards and Server Actions will verify sessions with `supabase.auth.getUser()`, enforce active-profile checks, and provision/manage staff accounts using a dedicated server-only `service_role` workflow (never exposed to browsers).
- **Phase 3 (Production & Sales Execution):** Atomic `SECURITY DEFINER` RPCs (`confirm_production`, `complete_sale`, stock intake/adjustment) will enforce role authorization, deterministic row locking, idempotency, weighted-average costing, and atomic rollback inside PostgreSQL without widening direct table write privileges.
