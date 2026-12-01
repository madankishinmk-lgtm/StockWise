# StockWise — Phase 2B Verification Report (Authentication & RBAC)

**Branch:** `feature/authentication-rbac`
**Stack:** Next.js 16.4.6 (App Router, Turbopack, Cache Components, Partial Prefetching), React 19, TypeScript 5, Tailwind CSS 4, Supabase Auth (`@supabase/ssr@0.12.7`), PostgreSQL 17 RLS

---

## 1. Implemented Authentication & RBAC Features

- **Separated Supabase Clients (`src/lib/supabase/`):**
  - `config.ts`: Static `process.env.NEXT_PUBLIC_*` reads compatible with Next.js client bundle inlining; fail-closed `{ isConfigured: false }` when missing/placeholder/invalid; defensive non-cryptographic rejection of `sb_secret_*`, `sbp_*`, `service_role_*`, and legacy non-`anon` JWTs.
  - `browser.ts`: Browser-side `createBrowserClient<Database>` using validated public credentials only.
  - `server.ts` (`server-only`): Request-scoped `createServerClient<Database>` using `await cookies()` and `await connection()` (Next.js 16 Cache Components safe).
  - `proxy.ts` (`server-only`) & `src/proxy.ts`: Session cookie refresh, `auth.getUser()` verification, open-redirect sanitization (`sanitizeRedirectPath`), anti-redirect-loop profile handling on `/login`, and `@supabase/ssr@0.12.7` `Cache-Control` / `Pragma` / `Expires` header preservation on both normal and redirect responses.
- **Server-Side Auth & RBAC (`src/lib/auth/`):**
  - `roles.ts`: Standardized roles (`owner`, `production_staff`, `cashier`), account statuses (`active`, `inactive`), `ROUTE_PERMISSIONS`, `canAccessRoute`, `canViewFinancialData`, `filterNavigationForRole`, `validateLoginInput`, `validateProfileRecord`, and `sanitizeRedirectPath`.
  - `server.ts` (`server-only`): Request-scoped React `cache()` `getAuthContext()`, `requireAuthenticatedUser()`, `requireActiveProfile()`, `requireAllowedRoles()`, `requireRouteAccess()`, and `assertAllowedRoles()`. Never trusts client-editable `user_metadata` or `getSession()`.
- **Auth UI, Actions & Role-Aware Shell:**
  - Dedicated `/login` route (email/password, Show/Hide toggle, pending state, generic invalid-credential error, no public registration) and `/access-unavailable` route (safe fallback for missing/inactive profiles).
  - `signInAction` and hardened `signOutAction` (`scope: "local"`, explicit error handling, accessible retry UI via `SignOutButton`, no redirect loop on logout failure).
  - `<Suspense>`-wrapped `(app)/layout.tsx`, role-filtered `Sidebar`, authenticated `Header` (name, role label, initials, Sign out), role-scoped `Dashboard` (financial placeholder cards rendered for `owner` only), and independent server-side `requireRouteAccess(...)` guards on all 8 application routes.
- **CI Integration (`.github/workflows/ci.yml`):** Added deterministic `npm test` step requiring zero Supabase credentials.

---

## 2. Automated Application Test Results (Executed)

| Suite | Command | Result | Details |
|---|---|---|---|
| **Unit Tests** (`tests/unit/rbac-and-validation.test.ts`) | `npm test` | **PASS (23 / 23)** | Login validation, open-redirect protection, profile/status/role validation, RBAC route matrix, financial data gating, sidebar filtering, public env privileged-key rejection, fail-closed local integration config parser. |
| **Mocked Server-Boundary Tests** (`tests/unit/auth-server-and-actions.test.ts`) | `npm test` | **PASS (13 / 13)** | `signInAction`, `signOutAction` (`scope: "local"`, error/retry, unconfigured), `getAuthContext`, `requireActiveProfile`, `requireRouteAccess`, `assertAllowedRoles`, `handleAuthProxy` (cookies + `Cache-Control`/`Pragma`/`Expires` preservation across normal and redirect responses, spoofed `user_metadata` ignored). |
| **Server Client Cache Safety Tests** (`tests/unit/supabase-server-client.test.ts`) | `npm test` | **PASS (2 / 2)** | Verifies `cookies()` → `connection()` → `createServerClient()` call order and fail-closed `null` return when unconfigured. |
| **Combined Unit / Mocked Suite** | `npm test` | **PASS (38 / 38)** | 3 test files passed, 0 failed, 0 skipped (no Docker or Supabase required). |
| **Local Supabase Integration Suite** (`tests/integration/supabase-auth-rbac.integration.test.ts`) | `npm run test:integration` | **PASS (5 / 5)** | Fail-closed live execution against local Supabase (`127.0.0.1:55321`): active `owner` login + `getUser()` + `get_owner_sales()` + `signOut({ scope: "local" })`, invalid password rejection, `cashier` spoofed `user_metadata` ignored, `production_staff` financial denial, inactive owner & missing-profile denial, plus verified post-run cleanup confirming zero leftover test profiles or auth users. |

---

## 3. Database Regression Test Results (Executed)

Executed via `npx supabase test db` against local PostgreSQL 17 (`127.0.0.1:55322`):

| Suite | Result | Counts |
|---|---|---|
| `supabase/tests/01_schema_and_constraints.test.sql` | **PASS** | 98 / 98 assertions passed |
| `supabase/tests/02_rls_and_security.test.sql` | **PASS** | 90 / 90 assertions passed |
| `supabase/tests/03_function_privileges_and_auth.test.sql` | **PASS** | 80 / 80 active local assertions passed + 3 explicitly `# skip` locally (hosted-only `public.rls_auto_enable()`) |
| **Total** | **PASS** | **271 TAP assertions** (268 active local PASS, 3 skipped locally, 0 failures) |

---

## 4. Static & Build Checks

| Command | Result | Notes |
|---|---|---|
| `npx next typegen` | **PASS** | Route types generated cleanly. |
| `npx tsc --noEmit` | **PASS** | 0 TypeScript errors. |
| `npm run lint` | **PASS** | 0 ESLint errors or warnings. |
| `git --no-pager diff --check` | **PASS** | 0 whitespace or conflict issues. |
| `npm run build` | **Manual PowerShell verification required** | Blocked inside the agent execution shell by the known Windows Turbopack child-worker TCP loopback `EACCES` limitation on `globals.css`; run `npm run build` in standard PowerShell before pushing and confirm GitHub Actions CI passes on PR. |

---

## 5. Manual Local Browser Verification Matrix

Verified manually by the project owner in a local browser against `npm run dev` and the local Supabase stack:

| Role / Scenario | Verification Scope | Result |
|---|---|---|
| **Owner (`owner`)** | Login, Dashboard (financial + operational placeholders), navigation & access to all 8 routes, page refresh / session persistence, Logout | **PASS** |
| **Post-Logout Protection** | Direct navigation to `/dashboard` and `/users` after logout (blocked / redirected to `/login`) | **PASS** |
| **Production Staff (`production_staff`)** | Login, allowed routes (`/dashboard`, `/ingredients`, `/products`, `/recipes`, `/production`), restricted routes (`/sales`, `/reports`, `/users`) denied | **PASS** |
| **Cashier (`cashier`)** | Login, allowed routes (`/dashboard`, `/products`, `/sales`), restricted routes (`/ingredients`, `/recipes`, `/production`, `/reports`, `/users`) denied | **PASS** |
| **Next.js Prerender Stability** | `Date.now()` prerender overlay error absent; Owner login/logout verified working after fix | **PASS** |

---

## 6. Next.js 16 `Date.now()` Prerender Issue & Fix

- **Symptom:** Next.js 16.4.6 dev overlay reported *"Next.js encountered the unstable value `Date.now()` while prerendering"* attributed to `<AuthenticatedShell>{children}</AuthenticatedShell>` in `src/app/(app)/layout.tsx`.
- **Root Cause:** No `Date.now()` exists in StockWise's own source code. During Cache Components prerender validation, `createSupabaseServerClient()` resolved `await cookies()`, instantiated the Supabase server client, and `auth.getUser()` invoked `@supabase/auth-js` `GoTrueClient` session-expiry checks that call `Date.now()`.
- **Fix:** Added `await connection()` (from `next/server`) inside `src/lib/supabase/server.ts` after `await cookies()` and before `createServerClient(...)`. This stops prerendering at the server client boundary while keeping `cacheComponents: true`, `<Suspense>` boundaries, and fail-closed unconfigured behavior intact.
- **Verification:** Covered by `tests/unit/supabase-server-client.test.ts` (`cookies` → `connection` → `createServerClient` ordering) and verified absent in manual local browser testing (with Owner login/logout still passing).

---

## 7. Remaining Limitations & Known Issues

1. **Production Build Verification:** Run `npm run build` in your standard local PowerShell terminal (outside the agent shell) before pushing, and verify GitHub Actions CI passes on the pull request into `develop`.
2. **Untracked Local Studio Snippets:** Local Supabase Studio created untracked SQL files under `supabase/snippets/` (`Untitled query 762.sql`, `Untitled query 875.sql`). Exclude `supabase/snippets/` when staging files for Git commit (or add `snippets` to `supabase/.gitignore` in a separate housekeeping step).
3. **Vite 8 Config Notice:** Vitest 5 prints a non-blocking informational warning about ESM syntax in `vitest.config.ts` (all 38 unit and 5 integration tests pass cleanly).
4. **Deferred Beyond Phase 2B:** Live master-data CRUD, production/sales transactions (`confirm_production`, `complete_sale`), live dashboard metrics/Recharts reports, staff management CRUD, password recovery, MFA, and Vercel deployment remain intentionally deferred to Phases 3–5.
