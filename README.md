# StockWise — Bakery Inventory & Sales Management System

**StockWise** is a web-based inventory, production, and sales management system for a simulated single-location bakery, built incrementally for the Information Systems Agile Project Management with DevOps (ISAPMD) university final project.

> **Current Status:** Phase 1 — Project Foundation & UI Setup (Complete).
> Not production-ready. Database tables, authentication, and business transactions are intentionally deferred to Phase 2+.

---

## Technology Stack

| Layer | Technology | Status |
|---|---|---|
| Framework | Next.js 16 (App Router) | Configured |
| Language | TypeScript 5 | Configured |
| Styling | Tailwind CSS 4 | Configured |
| Linting | ESLint 9 (`eslint-config-next`) | Configured |
| Database | Supabase PostgreSQL | Planned (Phase 2) |
| Authentication | Supabase Auth | Planned (Phase 2) |
| Charts | Recharts | Planned (Phase 4) |
| CI | GitHub Actions | Planned (Phase 2) |
| Hosting | Vercel | Planned (Phase 2+) |

---

## Installation

### Prerequisites

- Node.js 20+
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

# Run TypeScript type checking
npx tsc --noEmit

# Run ESLint
npm run lint

# Run a production build
npm run build
```

Open [http://localhost:3000](http://localhost:3000) in your browser; the root route redirects to `/dashboard`.

---

## Project Structure

```text
StockWise/
├── docs/
│   └── PROJECT_SPEC.md                 # Full functional & technical specification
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
│       └── index.ts                    # Domain & UI TypeScript types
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
| **Phase 2** | Supabase schema, authentication, server-side RBAC, user/ingredient/product/recipe management | Pending |
| **Phase 3** | Atomic production recording & sales/POS transactions | Pending |
| **Phase 4** | Live dashboard metrics & Recharts financial/stock reports | Pending |
| **Phase 5** | Automated testing, CI/CD refinements, deployment | Pending |

See [docs/PROJECT_SPEC.md](docs/PROJECT_SPEC.md) for full business rules, user roles, and workflow details.
