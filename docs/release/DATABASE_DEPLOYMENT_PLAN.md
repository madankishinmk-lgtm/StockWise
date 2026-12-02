# StockWise — Database Deployment Plan

**Document Purpose:** Controlled release plan for synchronizing StockWise PostgreSQL migrations to the hosted Supabase project (`dhrfrwwuyaffosfuklho`).

> **GATE 1 — EXPLICIT APPROVAL REQUIRED:**
> Hosted Supabase migrations **6–10** have **NOT** been applied during Phase 5.7. **Do NOT execute `npx supabase db push` until the Development Lead explicitly approves Gate 1.**

---

## 1. Current Database State
- **Local Docker Supabase (`127.0.0.1:55322`):**
  - Migrations `20261125000001` through `20261202000010` (all **10** migrations) applied cleanly.
  - 12 application tables, 8 operational views, 8 Owner financial RPCs, 6 transactional write RPCs, and 8 Owner reporting RPCs verified via **421/421 pgTAP assertions** (Suites 1–8).
  - Local auth state preserved: `auth.users = 3`, `public.profiles = 3`.
- **Hosted Supabase (`dhrfrwwuyaffosfuklho`):**
  - Migrations **1–5** (Phase 2A foundation) synchronized previously (`docs/PROJECT_SPEC.md` §9).
  - Migrations **6–10** are **PENDING** approval (Gate 1) and have **NOT** been pushed.

---

## 2. Migration Inventory (All 10 Version-Controlled Migrations)

| # | Migration File | Purpose | Schema / Security Impact | Local Status | Hosted Status |
|---|---|---|---|---|---|
| 1 | `20261125000001_initial_types_and_core_tables.sql` | Enums, `set_updated_at()`, `profiles`, `ingredients`, `products`, `recipe_items` | 4 core tables, FKs (`ON DELETE RESTRICT`) | Applied | Applied (Phase 2A) |
| 2 | `20261125000002_inventory_production_and_sales_tables.sql` | Stock balances, movement ledgers, production, sales tables & triggers | 8 tables (12 total), append-only immutability | Applied | Applied (Phase 2A) |
| 3 | `20261125000003_security_helpers_rls_and_grants.sql` | RLS on all 12 tables, column-level financial revokes, 8 operational views, 8 Owner RPCs | Full RBAC & financial isolation | Applied | Applied (Phase 2A) |
| 4 | `20261125000004_database_integrity_hardening.sql` | Finite `NUMERIC` checks, `base_unit` lock, historical immutability, `service_role` hardening | Integrity & least-privilege hardening | Applied | Applied (Phase 2A) |
| 5 | `20261125000005_security_advisor_hardening.sql` | Security Advisor hardening for `public.rls_auto_enable()` | Advisor compliance | Applied | Applied (Phase 2A) |
| 6 | `20261130000006_ingredient_stock_intake_and_adjustment_rpcs.sql` | `record_ingredient_stock_intake`, `record_ingredient_stock_adjustment`, partial unique idempotency index | Additive RPCs + index (Owner-only) | Applied | **PENDING (Gate 1)** |
| 7 | `20261130000007_recipe_batch_output_status_and_rpcs.sql` | Adds `batch_output_quantity` & `is_active` to `recipe_items`; `save_product_recipe`, `set_product_recipe_active_status` | Additive columns (with safe defaults) + Owner-only RPCs | Applied | **PENDING (Gate 1)** |
| 8 | `20261201000008_confirm_production_rpc.sql` | Atomic `confirm_production` RPC (Owner & Production Staff) | Additive `SECURITY DEFINER` RPC | Applied | **PENDING (Gate 1)** |
| 9 | `20261201000009_complete_sale_rpc.sql` | Atomic `complete_sale` RPC (Owner & Cashier; operational-only return) | Additive `SECURITY DEFINER` RPC | Applied | **PENDING (Gate 1)** |
| 10 | `20261202000010_reports_analytics_rpcs.sql` | 4 time-range indexes + 8 Owner-only WIB reporting RPCs (`get_report_*`) | Additive indexes + read-only `SECURITY DEFINER` RPCs | Applied | **PENDING (Gate 1)** |

---

## 3. Migration Dependencies & Compatibility
- Strict sequential order `000006 → 000007 → 000008 → 000009 → 000010`.
- Migration 8 (`confirm_production`) depends on Migration 7 (`recipe_items.batch_output_quantity`, `recipe_items.is_active`).
- Migration 10 (`get_report_*`) depends on Migrations 1–4 tables/helpers and is 100% additive.
- **12-Table Invariant Preserved:** Zero new tables, zero table/column drops, zero `supabase/seed.sql` execution (`db push` never pushes `seed.sql` unless `--include-seed` is passed — **never pass `--include-seed`**).

---

## 4. Deployment Prerequisites & Backup Requirements
1. Explicit Development Lead approval of **Gate 1**.
2. Branch `feature/reports-analytics` reviewed and merged to `develop` / `main`.
3. **Mandatory Backup Before Push:** Create a hosted database backup/snapshot via **Supabase Dashboard → Database → Backups** (or logical `pg_dump`) prior to running `npx supabase db push`.
4. Run mandatory dry-run first:
   ```powershell
   npx supabase migration list --remote
   npx supabase db push --dry-run
   ```
5. Confirm dry-run lists **only** Migrations 6–10 with zero destructive drops and zero `seed.sql`.

---

## 5. Risk Assessment

| Risk | Severity | Mitigation |
|---|---|---|
| Deploying app before Migrations 6–10 exist on hosted DB | **High** | Always execute and verify Gate 1 (`db push`) **before** deploying the Next.js production build (Gate 2). |
| Accidental execution of `supabase db reset` or `--include-seed` | **Critical** | Never run `db reset` against remote; never pass `--include-seed` to `db push`. |
| Hosted Security Advisor warnings on new `SECURITY DEFINER` RPCs | **Low** | All RPCs in Migrations 6–10 enforce `SET search_path = ''`, `REVOKE ALL FROM PUBLIC, anon`, and internal role checks (`42501`); rescan Security Advisor post-push. |

---

## 6. Post-Push Validation Procedure
1. Run `npx supabase migration list --remote` and confirm all 10 migrations (`000001`–`000010`) show matched Local & Remote status.
2. Open **Supabase Dashboard → Database → Advisors (Security Advisor)** and verify zero RLS-disabled tables, zero `security_definer_view` warnings, and zero unguarded `PUBLIC`/`anon` `EXECUTE` privileges.
3. Verify existing hosted `auth.users` and `public.profiles` remain intact (see `docs/authentication/ACCOUNT_PROVISIONING.md` §2 for initial hosted Owner provisioning if none exists yet).

---

## 7. Rollback / Recovery Strategy
- **Never** run `npx supabase db reset` on hosted Supabase.
- Migrations 6–10 are additive (`CREATE OR REPLACE FUNCTION`, `CREATE INDEX IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN`). If a defect is discovered post-push, deploy a reviewed **forward-fix migration** (`npx supabase migration new fix_...`) or restore from the pre-deployment Supabase snapshot if required.

---

## 8. Explicit Approval Gate (Gate 1)
- **Current Status:** **PENDING / BLOCKED (Awaiting Development Lead Approval)**
- **Authorized Executor:** Development Lead / Project Owner only
- **Command (only after approval & backup):** `npx supabase db push`
