# StockWise — Deployment & Smoke Test Procedure

**Document Purpose:** Step-by-step release runbook distinguishing **Local Verification**, **Preview Deployment**, and **Production Deployment** (Vercel + Hosted Supabase).

> **Strict Order of Operations:** Always complete **Gate 1 (Hosted Database Migrations 6–10)** *before* promoting **Gate 2 (Production Next.js Application Build)** so the live application never calls RPCs that do not yet exist in hosted PostgreSQL.

---

## 1. Pre-Deployment Checks (Local)
1. Confirm branch and clean working tree after committing approved changes (`git status`, `git diff --check`).
2. Run all automated quality gates locally:
   ```powershell
   npx next typegen
   npx tsc --noEmit
   npm run lint
   npm test
   npm run test:integration
   npx supabase test db
   npm run build
   ```
3. Confirm GitHub Actions CI (`.github/workflows/ci.yml`) is green on the PR targeting `develop` / `main`.

---

## 2. Deployment Prerequisites
- **Node.js Runtime:** Node.js `22 LTS` (matches `.github/workflows/ci.yml` and local `v22.20.0`).
- **Hosting Provider (Vercel — Recommended per `docs/PROJECT_SPEC.md` §4):**
  - Framework Preset: `Next.js`
  - Install Command: `npm ci`
  - Build Command: `npm run build`
  - Output Directory: default (`.next`)
- **Hosted Supabase Project (`dhrfrwwuyaffosfuklho`):**
  - Pre-migration backup snapshot taken.
  - Public signup disabled (`Allow new users to sign up = OFF`).

---

## 3. Database Deployment Approval & Execution (Gate 1)
Execute **only after explicit Development Lead approval**:
```powershell
# 1. Inspect remote vs local migration delta (read-only)
npx supabase migration list --remote

# 2. Dry-run pending migrations (confirm ONLY Migrations 6–10, NO seed.sql)
npx supabase db push --dry-run

# 3. Apply Migrations 6–10 to hosted Supabase (NEVER pass --include-seed, NEVER run db reset)
npx supabase db push

# 4. Verify synchronized history
npx supabase migration list --remote
```
Then inspect **Supabase Dashboard → Database → Security Advisor** and confirm zero RLS or `security_definer_view` warnings.

---

## 4. Environment Setup (Preview vs. Production)
Configure in Vercel Project Settings → **Environment Variables** (see `docs/release/ENVIRONMENT_CONFIGURATION.md`):
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_APP_URL`
- *(Never configure `SUPABASE_SERVICE_ROLE_KEY` or `LOCAL_SEED_*` in Vercel runtime.)*

Update **Hosted Supabase Dashboard → Authentication → URL Configuration**:
- **Site URL:** `https://<production-domain>`
- **Redirect URLs:** `https://<production-domain>/**` (and Vercel preview wildcard if preview deployments are enabled).

---

## 5. Hosting Deployment Steps (Preview → Production — Gate 2)
1. **Preview Deployment:** Open PR to `develop` / `main` → verify Vercel Preview build succeeds → verify preview URL loads `/login` cleanly.
2. **Production Deployment:** Merge approved PR to `main` → monitor Vercel Production build logs until status = **Ready** → record exact deployment URL and commit SHA.

---

## 6. Post-Deployment Production Smoke Tests (Execute ONLY After Live Deployment)
*(Current Status: **PENDING — Production Deployment Not Yet Executed**)*

1. **Authentication (`/login`):**
   - Confirm unauthenticated `/dashboard` redirects to `/login`.
   - Sign in as Owner, Production Staff, and Cashier; confirm sign-out clears session cleanly.
   - Confirm public self-registration is unavailable.
2. **Role-Based Access Control:**
   - Cashier navigating directly to `/ingredients`, `/recipes`, `/production`, `/reports`, `/users` receives `AccessDeniedState`.
   - Production Staff navigating directly to `/sales`, `/reports`, `/users` receives `AccessDeniedState`.
3. **Dashboard (`/dashboard`):**
   - Owner sees live KPIs, 7-day trend, alerts, recent sales/production, and `Updated HH:mm:ss WIB` refresh controls.
   - Production Staff & Cashier see operational-only views with **zero** COGS, Estimated Gross Profit, or inventory valuation.
   - Click `Refresh` and confirm WIB timestamp updates cleanly.
4. **Inventory (`/ingredients`, `/ingredients/movements`):**
   - Verify ingredient list loads with canonical base units; verify Owner Stock Intake updates stock and movement history.
5. **Production (`/production`):**
   - Record a test batch (or verify existing batches) and confirm atomic ingredient deduction + finished-product stock increment.
6. **POS / Sales (`/sales`):**
   - Complete a sale, confirm finished-product stock deducts (raw ingredients unchanged), verify printable receipt shows zero COGS, and verify Cashier Sales History shows own sales only.
7. **Reports (`/reports`):**
   - As Owner, switch date presets (`Last 7 days`, `Last 30 days`), toggle trend granularity (`Day | Week | Month`), and test CSV download (verify opening in spreadsheet shows clean headers and no formula evaluation).
8. **Error Monitoring:**
   - Check Vercel Runtime Logs and Supabase Logs (API / Auth / Postgres) for 15 minutes post-deploy for any `5xx`, `42501`, or hydration errors.

---

## 7. Rollback Reference
If any critical smoke test fails, immediately execute `docs/release/ROLLBACK_PLAN.md`.
