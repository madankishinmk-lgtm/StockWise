# StockWise — Bakery Inventory & Sales Management System

**StockWise** is a web-based inventory, production, and sales management system for a simulated single-location bakery, built incrementally for the Information Systems Agile Project Management with DevOps (ISAPMD) university final project.

> **Current Status:** Phase 2B — Authentication & Role-Based Access Control (Implemented; pending final review, manual browser check, and merge).
> Not production-ready. Live inventory CRUD, production recording, sales/POS execution, and financial reporting are intentionally deferred to Phases 3 and 4.

---

## Technology Stack

| Layer | Technology | Status |
|---|---|---|
| Framework | Next.js 16 (App Router) | Configured |
| Language | TypeScript 5 | Configured |
| Styling | Tailwind CSS 4 | Configured |
| Linting | ESLint 9 (`eslint-config-next`) | Configured |
| Database | Supabase PostgreSQL (12-table schema, 5 migrations, RLS, 271 pgTAP tests) | Deployed & Hardened (Phase 2A) |
| Authentication | Supabase Auth (`@supabase/ssr`, Next.js 16 `proxy.ts`, server-side RBAC) | Implemented (Phase 2B) |
| Testing | Vitest (unit, mocked server-boundary, local Supabase integration) & pgTAP | Configured (Phase 2A/2B) |
| Charts | Recharts | Planned (Phase 4) |
| CI | GitHub Actions (`typegen`, `tsc`, `lint`, `test`, `build`) | Configured |
| Hosting | Vercel | Planned (Phase 5) |

---

## Installation

### Prerequisites

- Node.js 20.9+ (Node.js 22 LTS recommended; matches CI)
- npm 10+

### Setup Steps

```bash
# 1. Navigate to the project directory
cd StockWise

# 2. Install dependencies
npm install

# 3. Copy the environment variable template (values needed starting Phase 2)
cp .env.example .env.local
```

> Never commit `.env.local` or any real credentials. `.gitignore` ignores `.env*` while keeping `.env.example` trackable.

---

## Local Development

```bash
# Start the local development server
npm run dev

# Generate Next.js route types
npx next typegen

# Run TypeScript type checking
npx tsc --noEmit

# Run ESLint
npm run lint

# Run unit and mocked authentication/RBAC tests (no Supabase credentials required)
npm test

# Run local Supabase Auth + RLS integration tests (requires local Docker stack)
npm run test:integration

# Run a production build
npm run build
```

Open [http://localhost:3000](http://localhost:3000) in your browser; unauthenticated visitors are redirected to `/login`, and authenticated active staff are routed to `/dashboard`.

---

## Continuous Integration

StockWise uses GitHub Actions (`.github/workflows/ci.yml`) to verify type safety, linting, and production build integrity before changes are merged.

### Purpose & Triggers

The **CI** workflow automatically runs on:

- Pushes to `main` and `develop`
- Pull requests targeting `main` and `develop`
- Manual execution via **workflow_dispatch** in the GitHub Actions tab

Superseded runs for the same branch or pull request are automatically canceled via workflow concurrency control, and the workflow runs with minimal `contents: read` permissions without requiring Supabase credentials or deployment secrets.

### Automated Validation Steps

Each run executes on `ubuntu-latest` with **Node.js 22 LTS** and npm dependency caching (`package-lock.json`):

1. **Install dependencies:** `npm ci`
2. **Generate Next.js route types:** `npx next typegen`
3. **Validate TypeScript types:** `npx tsc --noEmit`
4. **Run ESLint:** `npm run lint`
5. **Run unit tests:** `npm test` *(Vitest deterministic unit & mocked server-boundary tests; no Supabase secrets required)*
6. **Build production bundle:** `npm run build`

Any failing step fails the workflow automatically. Local Docker-backed integration tests (`npm run test:integration`) and pgTAP suites (`npx supabase test db`) remain separate from standard CI until ephemeral local-container database CI is added in a future phase.

### Branching Strategy & Pull Request Process

- **`main`**: Stable branch containing verified, release-ready milestones.
- **`develop`**: Integration branch where completed feature, fix, and infrastructure branches are merged first.
- **Task branches** (e.g., `ci/github-actions`, `feat/...`, `fix/...`): Short-lived branches created for focused work.

Before merging a pull request into `develop` or `main`:

1. Open a pull request describing the scope of changes and verification performed.
2. Wait for the GitHub Actions **CI** workflow to run and pass on the latest commit.
3. Review the diff and resolve all review comments before merging.

### Handling Failed CI Checks

If a CI check fails on a branch or pull request:

1. Open the failed job in the GitHub Actions tab and inspect the failing step logs.
2. Reproduce the issue locally using the same sequence (`npm ci`, `npx next typegen`, `npx tsc --noEmit`, `npm run lint`, `npm run build`).
3. Fix the underlying issue — do not suppress lint rules, weaken TypeScript checks, or bypass validation steps.
4. Commit and push the fix to the branch; GitHub Actions will cancel any superseded run and re-validate the updated commit.

---

## Database Foundation (Phase 2A)

StockWise uses a version-controlled Supabase PostgreSQL schema (`supabase/migrations/`) built around a single-location bakery production-based inventory model in Indonesian Rupiah (**IDR**):

- **12 Application Tables:** `profiles`, `ingredients`, `products`, `recipe_items`, `ingredient_stock_balances`, `product_stock_balances`, `ingredient_movements`, `product_movements`, `production_batches`, `production_consumptions`, `sales`, `sale_items`.
- **Defense-in-Depth Security & Hardening:** Explicit `REVOKE ALL` baseline, RLS enabled on all 12 tables, non-recursive `SECURITY DEFINER` role helpers, column-level revocation on financial/costing columns, `security_invoker = true` operational views, owner-only financial accessor functions, `base_unit` immutability guard, explicit finite numeric checks (`NaN`/`Infinity` rejected), NULL-safe movement reference matrices, historical transaction immutability triggers, and least-privilege `service_role` hardening.
- **Database Tests, Local Ports & Local Seed:** 188 automated pgTAP assertions in `supabase/tests/`, local Supabase configured on ports `55320`–`55329` (avoiding Windows reserved port conflicts), and optional idempotent local master-data seed in `supabase/seed.sql` (zero stock balances; never applied automatically to hosted Supabase).
- **Documentation:**
  - [Entity Relationship Diagram](docs/database/ERD.md)
  - [Data Dictionary & Costing Rules](docs/database/DATA_DICTIONARY.md)
  - [Database Security Architecture](docs/database/DATABASE_SECURITY.md)
  - [Migration, Testing & Type Generation Guide](docs/database/MIGRATION_GUIDE.md)

---

## Authentication & RBAC (Phase 2B)

StockWise implements cookie-based Supabase Auth (`@supabase/ssr`) and server-enforced RBAC across `owner`, `production_staff`, and `cashier`:

- **Dedicated Auth Routes:** `/login` (email/password sign-in, no public registration) and `/access-unavailable` (safe fallback for missing/inactive profiles).
- **Multi-Layer Enforcement:** Next.js 16 `src/proxy.ts` session refresh, `<Suspense>`-wrapped server authentication in `(app)/layout.tsx` (`cacheComponents: true` compatible), independent `requireRouteAccess(...)` guards on all 8 routes, `assertAllowedRoles(...)` for Server Actions/services, and Phase 2A PostgreSQL RLS.
- **Role-Aware UI Shell:** Sidebar navigation filtered by role, Header displaying authenticated profile name/role/initials with functional Sign out, and role-scoped Dashboard placeholders without exposing financial metrics to unauthorized roles.
- **Documentation:**
  - [Authentication Architecture & Session Guide](docs/authentication/AUTHENTICATION_GUIDE.md)
  - [Role-Based Access Matrix](docs/authentication/ROLE_ACCESS_MATRIX.md)
  - [Initial Owner & Staff Provisioning Guide](docs/authentication/ACCOUNT_PROVISIONING.md)
  - [Authentication & RBAC Test Plan](docs/authentication/AUTHENTICATION_TEST_PLAN.md)

---

## Project Structure

```text
StockWise/
├── .github/
│   └── workflows/
│       └── ci.yml                      # GitHub Actions CI workflow
├── docs/
│   ├── PROJECT_SPEC.md                 # Full functional & technical specification
│   └── database/
│       ├── ERD.md                      # Mermaid ERD (12 tables + auth.users)
│       ├── DATA_DICTIONARY.md          # Complete column & precision reference
│       ├── DATABASE_SECURITY.md        # Role matrix, RLS, grants, column protection
│       └── MIGRATION_GUIDE.md          # Local & remote Supabase CLI workflows
├── supabase/
│   ├── config.jsonc                    # Local Supabase CLI v3 configuration
│   ├── migrations/                     # Version-controlled PostgreSQL migrations
│   ├── tests/                          # pgTAP schema, constraint & RLS test suites
│   └── seed.sql                        # Optional fictional local master-data seed
├── public/                             # Static assets
├── src/
│   ├── app/                            # Next.js App Router
│   │   ├── (app)/                      # Shared DashboardShell route group
│   │   │   ├── layout.tsx              # Persistent sidebar + header layout
│   │   │   ├── loading.tsx             # Route-level loading skeleton
│   │   │   ├── dashboard/page.tsx      # Dashboard preview (empty/placeholder states)
│   │   │   ├── ingredients/page.tsx    # Ingredients placeholder (Phase 2)
│   │   │   ├── products/page.tsx       # Products placeholder (Phase 2)
│   │   │   ├── recipes/page.tsx        # Recipes placeholder (Phase 2)
│   │   │   ├── production/page.tsx     # Production placeholder (Phase 3)
│   │   │   ├── sales/page.tsx          # Sales/POS placeholder (Phase 3)
│   │   │   ├── reports/page.tsx        # Reports placeholder (Phase 4)
│   │   │   └── users/page.tsx          # User Management placeholder (Phase 2)
│   │   ├── globals.css                 # Warm off-white / amber design tokens & styles
│   │   ├── layout.tsx                  # Root HTML shell & metadata
│   │   ├── not-found.tsx               # Custom 404 page
│   │   └── page.tsx                    # Root redirect to /dashboard
│   ├── components/
│   │   ├── layout/                     # DashboardShell, Sidebar, Header
│   │   └── ui/                         # Badge, EmptyState, LoadingState, NavIcon,
│   │                                   # PageHeader, PlaceholderBanner, SectionCard,
│   │                                   # StatCard, UnavailableState
│   ├── lib/
│   │   ├── supabase/config.ts          # Phase 2 Supabase env helper scaffolding
│   │   ├── validations/common.ts       # Shared pure validation helpers (Phase 2+)
│   │   ├── navigation.ts               # Sidebar navigation groups & role metadata
│   │   └── utils.ts                    # Shared formatting & class utilities
│   ├── services/
│   │   └── index.ts                    # Service layer result contracts (Phase 2+)
│   └── types/
│       ├── database.ts                 # Supabase CLI-generated DB types (local Postgres)
│       └── index.ts                    # Domain & UI TypeScript types (DecimalString)
├── tests/
│   └── README.md                       # Planned test layout for Phase 2+
├── .env.example                        # Placeholder Supabase environment variables
├── .gitignore
├── eslint.config.mjs
├── next.config.ts
├── package.json
├── tsconfig.json
└── README.md
```

---

## Current Development Status

| Phase | Scope | Status |
|---|---|---|
| **Phase 1** | Project foundation, responsive UI shell, 8 routes, dashboard preview, documentation | Complete |
| **CI Foundation** | GitHub Actions CI workflow (`typegen`, `tsc`, `lint`, `build`) | Complete |
| **Phase 2A** | Supabase PostgreSQL 12-table schema, 5 migrations, hardening, RLS, grants, 271 pgTAP tests, DB docs | Complete |
| **Phase 2B** | Supabase Auth (`@supabase/ssr`), Next.js 16 `proxy.ts`, server-side RBAC, `/login`, role-aware shell, Vitest suites, auth docs | Implemented (In Review) |
| **Phase 3** | Master data CRUD, atomic production recording & sales/POS transactions | Pending |
| **Phase 4** | Live dashboard metrics & Recharts financial/stock reports | Pending |
| **Phase 5** | Automated testing, CI/CD refinements, deployment | Pending |

See [docs/PROJECT_SPEC.md](docs/PROJECT_SPEC.md) for full business rules, user roles, and workflow details.
