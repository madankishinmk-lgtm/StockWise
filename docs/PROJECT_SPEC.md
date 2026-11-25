# StockWise — Project Specification

**Version:** 1.0 (Phase 1)
**Course:** Information Systems Agile Project Management with DevOps (ISAPMD)
**Type:** University Final Project — Simulated Single-Location Bakery System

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
| **Recipes** | `/recipes` | Product-to-ingredient formulas and batch yields | Phase 2 |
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
| Database | Supabase PostgreSQL | Relational persistence, atomic transactions, Row Level Security *(Phase 2)* |
| Authentication | Supabase Authentication | Session management and identity verification *(Phase 2)* |
| Reporting Charts | Recharts | Financial and inventory visualizations *(Phase 4)* |
| CI | GitHub Actions | Automated lint, type-check, and build verification *(Phase 2+)* |
| Deployment | Vercel | Hosting and preview environments *(Phase 2+)* |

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
5. **Safe PostgreSQL `NUMERIC` Handling:** Monetary amounts and stock quantities stored as PostgreSQL `NUMERIC` must not undergo unsafe IEEE-754 floating-point arithmetic; domain types use `DecimalValue` (`string | number`) so exact decimal math or database-side calculations can be used in Phase 2/3.
6. **Atomic Transactions & Idempotency:** Production batch recording and sales/POS transactions must run inside atomic PostgreSQL transactions (e.g., transactional RPC functions with row-level locking) and enforce idempotency / duplicate-submission protection.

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
| **Phase 1 (Current)** | Next.js project foundation, maintainable folder structure, responsive dashboard shell, 8 working navigation routes, dashboard preview with honest empty states, documentation, build/lint verification. |
| **Phase 2** | Supabase PostgreSQL schema & migrations, Supabase Auth, server-side RBAC, User Management, Ingredients CRUD & replenishment, Products & Recipes CRUD, GitHub Actions CI. |
| **Phase 3** | Atomic Production batch recording, atomic Sales / POS transactions, stock movement ledger, concurrency & duplicate-submission safeguards. |
| **Phase 4** | Live Dashboard metrics, Recharts financial & inventory reports (Revenue, COGS, Estimated Gross Profit), low-stock monitoring refinements. |
| **Phase 5** | Automated test coverage, security hardening, accessibility review, and Vercel deployment preparation. |

---

## 9. Current Implementation Status

### Completed (Phase 1)
- Next.js 16 (App Router) initialized with TypeScript, Tailwind CSS 4, ESLint, and `src/` directory.
- Maintainable directory structure covering routes, layout components, reusable UI components, types, and future-ready scaffolding for Supabase config, service contracts, validation helpers, and tests.
- Responsive SaaS dashboard shell (`DashboardShell`, `Sidebar`, `Header`) with warm off-white surface palette, dark charcoal text, amber accents, keyboard focus indicators, and skip-to-content link.
- Working navigation across all 8 modules with zero broken links: `/dashboard`, `/ingredients`, `/products`, `/recipes`, `/production`, `/sales`, `/reports`, `/users`.
- Consistent UI state primitives: `LoadingState`, `EmptyState`, `UnavailableState`, `PlaceholderBanner`, `StatCard`, `SectionCard`, `Badge`, `PageHeader`, plus route-level `loading.tsx` and `not-found.tsx`.
- Dashboard preview containing clearly labeled placeholder cards and empty-state sections (Revenue, Estimated Gross Profit, Low-Stock Ingredients, Finished-Product Stock, Recent Transactions) without fabricated performance data.
- Project documentation (`docs/PROJECT_SPEC.md`, `README.md`, `.env.example`, `tests/README.md`) and `.gitignore` protecting secret `.env*` files while allowing `.env.example`.

### Intentionally Not Implemented Yet
- Supabase database tables, migrations, or live queries.
- Authentication login/logout flows or live session checks.
- CRUD operations, production batches, or sales transactions.
- Recharts financial visualizations.
- Automated test runner / test suite execution.
- GitHub Actions workflows or Vercel deployment.
