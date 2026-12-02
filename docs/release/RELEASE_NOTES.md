# StockWise — Release Notes (`v1.0.0-rc1` Release Candidate)

**Proposed Version:** `v1.0.0-rc1` (MVP Release Candidate)  
**Prepared Date:** 2026-12-02  
**Source Branch:** `feature/reports-analytics`  
**Deployment Status:** **PREPARED & LOCALLY VERIFIED — NOT YET DEPLOYED TO PRODUCTION** *(Pending Gate 1 Hosted DB Migration Approval & Gate 2 Hosting Setup/Deployment)*

---

## 1. Project Overview
**StockWise** is a web-based inventory, production, sales/POS, and analytics management system for a single-location UMKM bakery operating in Indonesian Rupiah (IDR), built with Next.js 16.4.6 (App Router), TypeScript 5, Tailwind CSS 4, and Supabase PostgreSQL.

---

## 2. Features Included in This Release Candidate

### Role-Based Access & Security
- Closed staff-only authentication (`@supabase/ssr`, Next.js 16 `proxy.ts`, server-verified `auth.getUser()`, active `public.profiles` verification).
- 3-layer defense-in-depth RBAC across **Owner / Administrator**, **Production Staff**, and **Cashier** (route guards, `server-only` service guards, PostgreSQL RLS & column-level financial isolation).
- Local development auth bootstrap (`npm run seed:local-users`) with strict loopback-only enforcement.

### Raw Ingredient Inventory & Movement History (`/ingredients`, `/ingredients/movements`)
- Full Owner catalog CRUD (canonical base units `g`, `ml`, `pcs`, reorder thresholds, soft deactivation/reactivation, post-dependency `base_unit` lock).
- Atomic Stock Intake & Stock Adjustment RPCs (`record_ingredient_stock_intake`, `record_ingredient_stock_adjustment`) with weighted-average IDR costing, idempotency, and zero-stock residual absorption.
- Read-only operational Ingredient Movement History with search, ingredient/type/date filters, and pagination (financial columns excluded).

### Finished Products & Recipes (`/products`, `/recipes`)
- Separate finished-product inventory domain (integer stock units, IDR selling prices, soft deactivation/reactivation; Cashier RLS scoped to active products only).
- Atomic Recipe Management (`save_product_recipe`, `set_product_recipe_active_status`) supporting per-batch output quantities (`batch_output_quantity`) and active/inactive recipe status.

### Production Management (`/production`)
- Atomic `confirm_production` RPC with deterministic `FOR UPDATE` row locking, recipe scaling, raw ingredient deduction, finished-product increment, weighted-average production costing, and idempotency.
- Live ingredient preview modal, operational batch history, and consumption breakdown modal.

### Sales / POS (`/sales`)
- Atomic `complete_sale` RPC deducting **finished-product stock only** (raw ingredients never deducted during sales), server-side IDR pricing, internal weighted-average COGS snapshots, and idempotency.
- Responsive POS Checkout, paginated Sales History (Owner sees all sales; Cashier sees own sales only via RLS), and browser-printable operational receipt modal (zero COGS exposed).

### Owner-Only Reports & Analytics (`/reports`)
- 8 hardened Owner-only PostgreSQL reporting RPCs (`get_report_*`) using canonical `Asia/Jakarta` (WIB) half-open date boundaries (max 366 days) and exact PostgreSQL `NUMERIC` arithmetic.
- Sales & Estimated Gross Profit KPIs (with operating-expense disclaimer), gap-filled Day/Week/Month trend charts, sortable Product Performance, Point-in-Time Inventory Valuation & Alerts, Ingredient Movement Summaries, Production Output & Consumption tables, and RFC-4180 CSV export with spreadsheet formula-injection neutralization.

### Live Role-Scoped Dashboard (`/dashboard`)
- Live Owner, Production Staff, and Cashier dashboards with strict financial isolation, per-widget error isolation, operational alerts, quick actions, and role-agnostic `router.refresh()` controls (manual refresh, 60-second visibility-aware auto-refresh, offline→online recovery, and WIB timestamp).

---

## 3. Testing & Validation Evidence (Local Verified Baseline — Phase 5.5)
- **Vitest Unit Tests:** 25 files, **202/202 PASS**
- **Vitest Local Auth/RBAC Integration Tests:** 1 file, **5/5 PASS**
- **PostgreSQL pgTAP Database Tests (Suites 1–8):** 8 suites, **421/421 PASS**
- **Static Checks:** `npx tsc --noEmit` (**0 errors**), `npm run lint` (**0 errors, 0 warnings**), `git diff --check` (**clean**)
- **Local Production Build (`npm run build`):** **PASS** (verified locally by Development Lead in Phase 5.5)
- **Manual Browser Walkthroughs (Owner, Production Staff, Cashier):** **PASS** (Stock Intake, Production Batch, POS Sale & Receipt, Reports & CSV Export, Dashboard Refresh)

---

## 4. Known Limitations & Deferred Changes
- **Production Deployment Not Yet Executed:** Hosting provider (Vercel) is not yet linked/configured in the repository, and hosted Supabase Migrations 6–10 await Gate 1 approval.
- **Deferred / Unapproved Change (`CR-001`):** Owner Staff Management UI (`/users`) remains **`Draft` / `NOT APPROVED`** (not implemented; `/users` displays an Owner-gated placeholder while accounts are managed per `docs/authentication/ACCOUNT_PROVISIONING.md`).
- **Explicitly Outside MVP Scope:** Operating expense tracking / Net Profit accounting, payment gateway integration, refunds/discounts/tax rules, multi-location support, and public self-registration.
