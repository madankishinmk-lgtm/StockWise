# StockWise — Project Specification

**Version:** 1.9 (Phase 4 — Sales / POS)
**Course:** Information Systems Agile Project Management with DevOps (ISAPMD)
**Type:** University Final Project — Simulated Single-Location Bakery System (Currency: Indonesian Rupiah / IDR)

---

## 1. Project Overview

StockWise is a web-based inventory, production, and sales management system designed for a simulated small bakery operating at a single location.

The project is developed incrementally following Agile Scrum and DevOps practices. All bakery scenarios, workflows, and client context are simulated for academic purposes; no real client interviews, customer feedback, sales records, or commercial validation are fabricated or claimed.

---

## 2. Target Users and Roles

### Owner / Administrator
- Manage raw ingredients, bakery products, recipes, and staff accounts.
- View production history and sales history.
- Access financial reports (revenue, COGS, estimated gross profit) and operational dashboard.

### Production Staff
- View required ingredient inventory information.
- Record production batches.
- View finished-product stock.
- Cannot manage users or access financial reports.

### Cashier
- Record sales / POS transactions.
- View authorized sales history.
- Cannot manage ingredients, recipes, users, or financial reports.

---

## 3. Core Modules

| Module | Route | Purpose | Target Phase |
|---|---|---|---|
| **Dashboard** | `/dashboard` | Operational overview: revenue, estimated gross profit, low-stock alerts, finished-product stock, recent transactions | Preview in Phase 1; Live in Phase 4 |
| **Ingredients** | `/ingredients` | Raw ingredient catalog, stock replenishment, reorder thresholds, low-stock monitoring | Phase 2 |
| **Products** | `/products` | Finished bakery product catalog, selling prices, finished-product inventory visibility | Phase 2 |
| **Recipes** | `/recipes` | Per-unit product-to-ingredient formulas (`recipe_items` in canonical base units `g`, `ml`, `pcs`) | Phase 2A (Schema) / Phase 2B (UI) |
| **Production** | `/production` | Production batch recording with atomic ingredient deduction and finished-product stock increment | Phase 3 |
| **Sales / POS** | `/sales` | Point-of-sale transaction recording and authorized sales history | Phase 3 |
| **Reports** | `/reports` | Revenue, COGS, estimated gross profit reporting, and stock movement history | Phase 4 |
| **User Management** | `/users` | Staff account administration and role management | Phase 2 |

---

## 4. Technology Stack

| Layer | Technology | Role |
|---|---|---|
| Framework | Next.js 16 (App Router) | Full-stack React architecture, Server Components, routing |
| Language | TypeScript 5 | End-to-end static type safety |
| Styling | Tailwind CSS 4 | Responsive utility-first styling and design tokens |
| Database | Supabase PostgreSQL | Relational persistence, 12-table schema, weighted-average costing, Row Level Security *(Phase 2A)* |
| Authentication | Supabase Authentication (`@supabase/ssr`) | Server-verified cookie sessions, Next.js 16 `proxy.ts`, server-side RBAC *(Phase 2B)* |
| Reporting Charts | Recharts | Financial and inventory visualizations *(Phase 4)* |
| CI | GitHub Actions | Automated typegen, type-check, lint, and build verification *(Configured)* |
| Deployment | Vercel | Hosting and preview environments *(Phase 5)* |

---

## 5. Production-Based Inventory Workflow

```text
[Stock Replenishment]
         │
         ▼
  Ingredient Inventory  ──(Record Production Batch)──▶  Finished-Product Stock  ──(Record Sale / POS)──▶  Customer
                                │                                                      │
                    Deducts ingredients &                                  Deducts finished-product
                    records production cost                                stock ONLY (no second
                                                                           ingredient deduction)
```

1. **Stock Replenishment** increases **ingredient inventory** and updates stock movement history.
2. **Recording Production** uses a product's recipe to atomically deduct required raw ingredients and increase **finished-product stock**, capturing production cost.
3. **Recording Sales** atomically deducts **finished-product stock only** and records revenue and historical COGS. Raw ingredients are never deducted again during a sale.

---

## 6. Core Business Rules

All rules below govern Phase 2+ backend and transactional implementation:

1. **Separate Inventories:** Ingredient inventory and finished-product inventory are tracked as separate domains.
2. **Production Impact:** Recording production deducts ingredients and increases finished-product stock.
3. **Sales Impact:** Recording sales deducts finished-product stock only; ingredients must not be deducted again during sales.
4. **Non-Negative Stock:** Neither ingredient stock nor finished-product stock may ever become negative.
5. **Atomic Transactions:** Production and sales operations must execute inside atomic database transactions so partial updates cannot occur.
6. **Concurrency & Idempotency:** Stock-changing operations must be safe against concurrent requests (row-level locking / atomic checks) and duplicate submissions.
7. **Decimal Precision:** Financial values and stock quantities must use precise decimal calculations (e.g., PostgreSQL `NUMERIC`), avoiding binary floating-point rounding drift.
8. **Historical Immutability:** Historical sales prices and production costs must be preserved on transaction records and never retroactively altered when catalog prices or ingredient costs change.
9. **Revenue vs. Estimated Gross Profit:** Revenue and estimated gross profit are distinct metrics; estimated gross profit equals revenue minus recorded COGS.
10. **Operating Expenses Excluded:** Operating expenses (rent, utilities, payroll, overhead) are outside the MVP scope.
11. **Server-Side Authorization:** Role-based permissions must be enforced server-side (and with database Row Level Security), never relying solely on client-side UI hiding.

### Phase 2 Technical & Architecture Requirements (Supabase & Next.js 16)

Before implementing authentication and database features in Phase 2, the following architectural constraints must be respected:

1. **Next.js 16 Compatibility with Supabase SSR:** With `cacheComponents: true` enabled in `next.config.ts`, any Server Component reading runtime request data (`cookies()` / `headers()`) for Supabase SSR authentication must be wrapped inside a `<Suspense>` boundary (or `cacheComponents` evaluated accordingly), and session refresh must follow Next.js 16's `proxy.ts` convention (`export function proxy(...)`).
2. **Server-Verified Sessions:** Protected routes, Server Actions, and Route Handlers must verify the authenticated user on the server (e.g., via Supabase server-side user verification) rather than trusting client-side state or cookies alone.
3. **Defense-in-Depth RBAC:** Role-based access control must be enforced on the server (route guards / Server Actions) and in Supabase PostgreSQL Row Level Security (RLS) policies — never relying solely on hidden sidebar links.
4. **Owner-Only Financial Data Isolation:** Production Staff and Cashiers must never receive Owner-only financial metrics (Revenue, recorded COGS, Estimated Gross Profit) in page renders, RSC payloads, or API responses — including on `/dashboard`, where financial KPI cards must be server-gated to the `owner` role.
5. **Safe PostgreSQL `NUMERIC` & IDR Handling:** Monetary amounts (IDR `NUMERIC(16,2)`), weighted-average unit costs (`NUMERIC(16,4)`), and raw ingredient quantities (`NUMERIC(14,3)` in canonical `g`/`ml`/`pcs` base units) must never undergo unsafe IEEE-754 floating-point arithmetic, and all 28 PostgreSQL `NUMERIC` columns explicitly reject `'NaN'`, `'Infinity'`, and `'-Infinity'`. Finished products use indivisible `INTEGER` quantities. While Supabase CLI-generated database types (`src/types/database.ts`) accurately type PostgREST JSON numbers as `number`, authoritative financial calculations run strictly inside PostgreSQL using `NUMERIC`, and future Phase 3–4 financial RPCs will project exact base-10 decimal strings (`text` / `DecimalString`) so precision is never lost to JavaScript number parsing.
6. **Atomic Transactions, Immutability & Idempotency:** Production batch recording (`confirm_production`) and sales/POS transactions (`complete_sale`) must run inside atomic PostgreSQL `SECURITY DEFINER` RPCs with deterministic row-level locking (`FOR UPDATE`), `idempotency_key` deduplication, cross-table polymorphic reference validation, weighted-average costing, zero-stock-zero-value residual absorption, and rollback on failure. All 6 historical ledger/transaction tables enforce `BEFORE UPDATE OR DELETE` immutability triggers, `ingredients.base_unit` is locked once operational dependencies exist, and `service_role` has unnecessary `TRUNCATE`/destructive privileges revoked.

---

## 7. MVP Scope

### Included in MVP
- Role-based authentication and server-enforced authorization (Owner, Production Staff, Cashier).
- Ingredient inventory management, replenishment, reorder thresholds, and low-stock monitoring.
- Bakery product and recipe management.
- Production batch recording with atomic ingredient consumption and finished-product stock updates.
- Sales / POS transaction recording with atomic finished-product stock deduction.
- Revenue, recorded COGS, and estimated gross profit reporting.
- Stock movement history log.

### Explicitly Outside MVP
- Payment gateway integration.
- Operating expense tracking and net profit accounting.
- AI demand forecasting or automated purchasing.
- Multi-location bakery management.
- Customer CRM or loyalty programs.

---

## 8. Future Development Phases

| Phase | Planned Deliverables |
|---|---|
| **Phase 1** | Next.js project foundation, maintainable folder structure, responsive dashboard shell, 8 working navigation routes, dashboard preview with honest empty states, documentation, build/lint verification. |
| **CI Foundation** | GitHub Actions CI pipeline (`npm ci`, `next typegen`, `tsc --noEmit`, `lint`, `build`) verified on GitHub and merged into `develop`. |
| **Phase 2A** | Supabase CLI setup, 5 version-controlled migrations, 12-table PostgreSQL schema, weighted-average costing & IDR precision, RLS policies, explicit grants, column-level financial protection, 271 pgTAP tests, hosted migration sync, and database documentation (`docs/database/`). |
| **Phase 2B** | Supabase Auth (`@supabase/ssr`), Next.js 16 `proxy.ts` session refresh, `<Suspense>`-compatible server-verified auth & active-profile guards, centralized RBAC, `/login` and `/access-unavailable` routes, role-aware shell and dashboard placeholders, Vitest unit/mocked/integration test suites, CI test integration, and authentication documentation (`docs/authentication/`). |
| **Phase 3A** | Ingredient Management master data CRUD (`/ingredients`): live listing joined with operational stock quantities (`v_ingredient_stock_quantities`), search by name/code, status & base-unit filtering, Owner create/edit/soft-deactivate/reactivate with server-side validation and RLS enforcement, Production Staff read-only view, Cashier access denial, unit & server-boundary tests, and ingredient documentation (`docs/ingredients/`). |
| **Phase 3B** | Atomic Stock Intake and Stock Adjustment for raw ingredients: Migration 6 (`record_ingredient_stock_intake`, `record_ingredient_stock_adjustment`, partial unique idempotency index), exact PostgreSQL `NUMERIC` weighted-average costing and zero-stock residual absorption, Owner-only UI modals integrated into `/ingredients`, server-side validation and RBAC, pgTAP + Vitest test suites, and technical documentation. |
| **Phase 3C** | Read-only Ingredient Movement History (`/ingredients/movements`): operational ledger projection via `v_ingredient_movements_operational` (financial columns excluded), server-side search by ingredient name/code, ingredient/type/date-range filters, bounded pagination with stable sorting (`moved_at DESC, id DESC`), Owner & Production Staff access with Cashier denial, unit/server-boundary tests, and documentation (`docs/ingredients/INGREDIENT_MOVEMENT_HISTORY.md`). |
| **Phase 3D** | Product Management catalog CRUD (`/products`): live product listing joined with operational finished-stock quantities (`v_product_stock_quantities`), IDR selling prices, search by name/code, status filtering, Owner create/edit/soft-deactivate/reactivate with server-side validation and RLS enforcement, Production Staff & Cashier read-only views (Cashier limited to active products by RLS), unit/server-boundary tests, and documentation (`docs/products/PRODUCT_MANAGEMENT.md`). |
| **Phase 3E** | Recipe Management (`/recipes`): Migration 7 (`20261130000007_recipe_batch_output_status_and_rpcs.sql`) adding `batch_output_quantity`, `is_active`, and Owner-only atomic RPCs (`save_product_recipe`, `set_product_recipe_active_status`); recipe catalog with search, status filter, detail modal, dynamic ingredient create/edit modal, and soft deactivation/reactivation; Owner full CRUD, Production Staff read-only view, Cashier access denial; pgTAP + Vitest test suites; and documentation (`docs/recipes/RECIPE_MANAGEMENT.md`). |
| **Phase 3F** | Production Management (`/production`): Migration 8 (`20261201000008_confirm_production_rpc.sql`) implementing atomic `public.confirm_production(...)` with deterministic `ORDER BY ingredient_id ASC FOR UPDATE` locking, batch scaling, weighted-average costing, zero-stock residual absorption, idempotency, and operational-only return payloads; `/production` recording modal with live ingredient preview, operational batch history & consumption detail modal, Owner & Production Staff access with Cashier denial, pgTAP Suite 6 (30 assertions), Vitest tests, and documentation (`docs/production/PRODUCTION_MANAGEMENT.md`). |
| **Phase 4 (Current — Sales / POS)** | Atomic Sales / POS (`/sales`): Migration 9 (`20261201000009_complete_sale_rpc.sql`) implementing atomic `public.complete_sale(...)` with deterministic `ORDER BY product_id ASC FOR UPDATE` locking, server-side IDR pricing, weighted-average COGS + zero-stock residual absorption, finished-product-only deduction, idempotency, and operational-only receipts; responsive POS checkout, Sales History (Cashier own-sales RLS vs Owner all-sales), printable operational receipt modal, pgTAP Suite 7 (32 assertions), Vitest tests, and documentation (`docs/sales/SALES_POS.md`). Live Dashboard metrics and Recharts financial reports follow next. |
| **Phase 5** | Automated test coverage, security hardening, accessibility review, and Vercel deployment preparation. |

---

## 9. Current Implementation Status

### Completed (Phase 1, CI Foundation, Phase 2A, Phase 2B, Phase 3A–3F & Phase 4 Sales/POS)
- Next.js 16 (App Router) initialized with TypeScript, Tailwind CSS 4, ESLint, and `src/` directory.
- Maintainable directory structure covering routes, layout components, reusable UI components, types, and future-ready scaffolding for Supabase clients, auth/RBAC guards, service contracts, validation helpers, and tests.
- Responsive SaaS dashboard shell (`DashboardShell`, `Sidebar`, `Header`) with warm off-white surface palette, dark charcoal text, amber accents, keyboard focus indicators, and skip-to-content link.
- Working role-gated navigation across all 8 modules with zero broken links: `/dashboard`, `/ingredients`, `/products`, `/recipes`, `/production`, `/sales`, `/reports`, `/users`.
- Consistent UI state primitives: `LoadingState`, `EmptyState`, `UnavailableState`, `PlaceholderBanner`, `StatCard`, `SectionCard`, `Badge`, `PageHeader`, `AccessDeniedState`, plus route-level `loading.tsx` and `not-found.tsx`.
- GitHub Actions CI workflow (`.github/workflows/ci.yml`) running `npm ci`, `npx next typegen`, `npx tsc --noEmit`, `npm run lint`, `npm test`, and `npm run build` without private Supabase credentials.
- Phase 2A Supabase PostgreSQL foundation implemented, hardened, and synchronized to hosted Supabase: 5 version-controlled migrations defining 12 application tables, explicit finite numeric constraints, `base_unit` protection, NULL-safe movement references, immutability triggers on all 6 historical tables, RLS on all 12 tables, column-level financial protection, `security_invoker = true` operational views, owner-only financial functions, `service_role` hardening, 271 pgTAP assertions, CLI-generated `src/types/database.ts`, and `docs/database/`.
- Phase 2B Authentication & RBAC implemented: separated Supabase SSR clients (`config.ts`, `browser.ts`, `server.ts`, `proxy.ts`), Next.js 16 `src/proxy.ts`, `<Suspense>`-compatible server auth & active-profile guards (`src/lib/auth/`), `/login` and `/access-unavailable` routes, Server Actions (`signInAction`, `signOutAction`), role-filtered sidebar, authenticated header with sign-out, role-scoped dashboard placeholders, Vitest unit/mocked/integration test suites, and `docs/authentication/`.
- Phase 3A Ingredient Management CRUD implemented on `/ingredients`: server-gated listing (`listIngredients`) joining `public.ingredients` with operational `v_ingredient_stock_quantities`, client search & filtering (name/code, active/inactive status, canonical base unit `g`/`ml`/`pcs`), Owner create/update/soft-deactivate/reactivate via Server Actions (`src/app/actions/ingredients.ts`) and `src/services/ingredients.ts`, Production Staff read-only access, Cashier denial, accessible modals and confirmation dialogs, and unit/server-boundary tests.
- Phase 3B Stock Intake & Stock Adjustment implemented: Migration 6 (`20261130000006_ingredient_stock_intake_and_adjustment_rpcs.sql`) adding atomic Owner-only `SECURITY DEFINER` RPCs (`record_ingredient_stock_intake`, `record_ingredient_stock_adjustment`) with row-level `FOR UPDATE` locking, idempotency protection, PostgreSQL `NUMERIC` weighted-average costing, non-negative stock enforcement, and zero-stock residual absorption; integrated Owner-only Stock Intake and Stock Adjustment modals on `/ingredients`; pgTAP database test suite (`04_stock_intake_and_adjustment.test.sql`); and Vitest unit/server-boundary tests.
- Phase 3C Ingredient Movement History implemented on `/ingredients/movements`: read-only operational audit ledger backed by `public.v_ingredient_movements_operational` (no financial columns), server-side search by ingredient name/code, ingredient/movement-type/date-range filters, bounded pagination with stable sorting (`moved_at DESC, id DESC`), Owner & Production Staff access with Cashier denial, and Vitest unit/server-boundary tests.
- Phase 3D Product Management CRUD implemented on `/products`: server-gated listing (`listProducts`) joining `public.products` with operational `v_product_stock_quantities`, IDR selling prices, search by name/code, status filtering, Owner create/update/soft-deactivate/reactivate via Server Actions (`src/app/actions/products.ts`) and `src/services/products.ts`, Production Staff and Cashier read-only views (Cashier limited to active products by RLS), accessible modals and confirmation dialogs, and Vitest unit/server-boundary tests.
- Phase 3E Recipe Management implemented on `/recipes`: Migration 7 (`20261130000007_recipe_batch_output_status_and_rpcs.sql`) adding `batch_output_quantity`, `is_active`, and atomic Owner-only RPCs (`save_product_recipe`, `set_product_recipe_active_status`); recipe catalog, detail modal, dynamic create/edit modal, and soft deactivation/reactivation; Production Staff read-only access and Cashier denial; pgTAP Suite 5 (`05_recipe_management.test.sql`); and Vitest unit/server-boundary tests.
- Phase 3F Production Management implemented on `/production`: Migration 8 (`20261201000008_confirm_production_rpc.sql`) adding atomic `public.confirm_production(...)` for Owner & Production Staff with deterministic row locking, batch scaling, weighted-average costing, zero-stock residual absorption, idempotency, and operational-only receipts; live `/production` recording modal with ingredient preview, operational batch history and consumption breakdown modal, pgTAP Suite 6 (`06_production_management.test.sql`, 30 assertions), and Vitest unit/server-boundary tests.
- Phase 4 Sales / POS implemented on `/sales`: Migration 9 (`20261201000009_complete_sale_rpc.sql`) adding atomic `public.complete_sale(...)` for Owner & Cashier with deterministic `product_id ASC FOR UPDATE` locking, server-side IDR pricing, weighted-average COGS with zero-stock residual absorption, finished-product-only deduction, idempotency, and operational-only receipts; responsive POS workspace, paginated Sales History (Cashier own-sales RLS vs Owner all-sales), printable operational receipt modal, pgTAP Suite 7 (`07_sales_pos.test.sql`, 32 assertions), and Vitest unit/server-boundary tests.

### Intentionally Not Implemented Yet (Phase 4 Reports / Phase 5)
- Staff Management CRUD UI/operations.
- Live dashboard metrics and Recharts financial visualizations.
- Password recovery, MFA, social login, or public registration.
- Vercel production deployment.
