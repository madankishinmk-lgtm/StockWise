# StockWise — Project Specification

**Version:** 1.1 (Phase 2A — Database Foundation)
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
| Authentication | Supabase Authentication | Session management and identity verification *(Phase 2B)* |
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
| **Phase 2A (Current)** | Supabase CLI setup, version-controlled 12-table PostgreSQL schema, weighted-average costing & IDR precision design, RLS policies, explicit least-privilege & column-level grants, operational views, owner-only financial functions, optional local seed, pgTAP test suites, interim TypeScript database contract, and database documentation (`docs/database/`). |
| **Phase 2B** | Supabase Auth integration, server-verified sessions, Next.js 16 `proxy.ts`, server-side RBAC route guards, staff provisioning, and Ingredients/Products/Recipes CRUD. |
| **Phase 3** | Atomic Production batch recording, atomic Sales / POS transactions, stock movement ledger, concurrency & duplicate-submission safeguards. |
| **Phase 4** | Live Dashboard metrics, Recharts financial & inventory reports (Revenue, COGS, Estimated Gross Profit), low-stock monitoring refinements. |
| **Phase 5** | Automated test coverage, security hardening, accessibility review, and Vercel deployment preparation. |

---

## 9. Current Implementation Status

### Completed (Phase 1, CI Foundation & Phase 2A Database Foundation)
- Next.js 16 (App Router) initialized with TypeScript, Tailwind CSS 4, ESLint, and `src/` directory.
- Maintainable directory structure covering routes, layout components, reusable UI components, types, and future-ready scaffolding for Supabase config, service contracts, validation helpers, and tests.
- Responsive SaaS dashboard shell (`DashboardShell`, `Sidebar`, `Header`) with warm off-white surface palette, dark charcoal text, amber accents, keyboard focus indicators, and skip-to-content link.
- Working navigation across all 8 modules with zero broken links: `/dashboard`, `/ingredients`, `/products`, `/recipes`, `/production`, `/sales`, `/reports`, `/users`.
- Consistent UI state primitives: `LoadingState`, `EmptyState`, `UnavailableState`, `PlaceholderBanner`, `StatCard`, `SectionCard`, `Badge`, `PageHeader`, plus route-level `loading.tsx` and `not-found.tsx`.
- Dashboard preview containing clearly labeled placeholder cards and empty-state sections (Revenue, Estimated Gross Profit, Low-Stock Ingredients, Finished-Product Stock, Recent Transactions) without fabricated performance data.
- GitHub Actions CI workflow (`.github/workflows/ci.yml`) verified and merged into `develop`.
- Phase 2A Supabase PostgreSQL foundation implemented and hardened in `supabase/`: 4 version-controlled migrations defining exactly 12 application tables, explicit finite numeric constraints, `base_unit` dependency protection, NULL-safe movement reference matrices, immutability triggers on all 6 historical tables, RLS on all 12 tables, column-level financial protection, `security_invoker = true` operational views, owner-only financial functions, `service_role` least-privilege hardening, optional local `seed.sql`, 188 pgTAP assertions (`supabase/tests/`), CLI-generated `src/types/database.ts`, domain contracts (`src/types/index.ts`), and full database documentation (`docs/database/`).

### Intentionally Not Implemented Yet (Phase 2B+)
- Owner-approved hosted Supabase migration push (remote database untouched).
- Authentication login/logout flows, live session checks, or Next.js `proxy.ts`.
- CRUD operations, production execution (`confirm_production`), or sales execution (`complete_sale`).
- Recharts financial visualizations or live dashboard metrics.
- Automated Vitest application test runner or Vercel deployment.
