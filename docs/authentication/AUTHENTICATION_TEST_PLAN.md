# StockWise — Authentication & RBAC Test Plan (Phase 2B)

This document defines the automated and manual verification strategy for StockWise authentication, profile validation, and role-based access control.

---

## 1. Automated Test Layers

| Layer | Command | Scope & Environment | Runs in GitHub Actions CI? |
|---|---|---|---|
| **Unit Tests** (`tests/unit/rbac-and-validation.test.ts`) | `npm test` | Pure Vitest tests (no mocks, no DB): login input validation, open-redirect sanitization, profile/status/role validation, RBAC route matrix, financial data gate, sidebar filtering, env fail-closed check. | **Yes** (no secrets required) |
| **Mocked Server-Boundary Tests** (`tests/unit/auth-server-and-actions.test.ts`) | `npm test` | Vitest tests against real `signInAction`, `signOutAction`, `getAuthContext`, `requireActiveProfile`, `requireRouteAccess`, `assertAllowedRoles`, and `handleAuthProxy` with mocked Supabase client and Next.js redirect signals. | **Yes** (no secrets required) |
| **Local Supabase Integration Tests** (`tests/integration/supabase-auth-rbac.integration.test.ts`) | `npm run test:integration` | **Fail-closed** real Supabase Auth (`signInWithPassword`, `getUser`, `signOut({ scope: "local" })`) + real PostgreSQL 17 RLS & `get_owner_sales()` RPC against local Docker Supabase (`127.0.0.1:55321`). Fails clearly if local Supabase is stopped, invalid, or non-local (never silently skipped). Tracks all ephemeral `*@stockwise.local.test` user IDs immediately for partial-setup-safe cleanup and verifies post-cleanup that zero test profiles or auth users remain. | No (local Docker only) |
| **PostgreSQL pgTAP Regression Suites** (`supabase/tests/*.test.sql`) | `npx supabase test db` | 271 TAP assertions across 3 suites verifying all 12 tables, constraints, RLS, column-level grants, `service_role` hardening, and `SECURITY DEFINER` function authorization. | No (local Docker only) |

---

## 2. Automated Scenario Coverage

- **Authentication & Hardening:** valid login, invalid credentials (generic message, no email enumeration), missing email/password, invalid email format, unauthenticated protected-route redirect, expired/invalid session redirect, successful logout (`scope: "local"`), failed & unconfigured logout (safe error, no redirect loop, retry support), `@supabase/ssr` refreshed cookies + `Cache-Control`/`Pragma`/`Expires` header preservation across normal and redirect responses, session verification via `auth.getUser()`, unsafe redirect rejection (`https://`, `//`, `/\`, `javascript:`, `/login` loop), privileged/secret key rejection in `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and fail-closed local integration config validation.
- **Profile Validation:** active `owner`, active `production_staff`, active `cashier`, missing profile, inactive profile, unknown/tampered role, ID mismatch, invalid status, missing Supabase configuration (fail closed — never bypasses auth).
- **Authorization:** `owner` access to all 8 routes + financial RPCs; `production_staff` denied `/sales`, `/reports`, `/users`, and financial data; `cashier` denied `/ingredients`, `/recipes`, `/production`, `/reports`, `/users`, and financial data; direct URL access blocked server-side; client-editable `user_metadata.role = "owner"` ignored in favor of database `public.profiles.role`.

---

## 3. Manual Browser Verification Checklist

After starting local Supabase (`npx supabase start`), ensuring `.env.local` targets local Supabase (`http://127.0.0.1:55321`), provisioning fictional local test accounts per `ACCOUNT_PROVISIONING.md`, and running `npm run dev`:

1. **Unauthenticated Redirect:** Open `http://localhost:3000/dashboard` and `http://localhost:3000/reports` in an incognito window → confirm redirect to `/login` (with `?next=%2Freports` for `/reports`).
2. **Validation & Safe Error:** Submit empty form → verify accessible inline field errors. Submit invalid password → verify generic `"Invalid email or password."` alert and confirm button disables while pending. Toggle **Show / Hide** password control.
3. **Owner Sign-In & Persistence:** Sign in as active `owner` → confirm redirect to `/dashboard`, Header shows Owner name, `"Owner / Administrator"`, initials, and Sign out button; Sidebar shows all 8 routes; Dashboard shows Revenue and Estimated Gross Profit placeholders; refresh page (`F5`) → session persists with no hydration warnings.
4. **Production Staff Isolation:** Sign out, sign in as active `production_staff` → confirm Sidebar shows only Dashboard, Ingredients, Products, Recipes, Production; Dashboard shows operational placeholders only (zero financial KPI cards); manually navigate to `/sales`, `/reports`, and `/users` → confirm server-rendered **Access Restricted** state on each.
5. **Cashier Isolation:** Sign out, sign in as active `cashier` → confirm Sidebar shows only Dashboard, Products, Sales; Dashboard shows active product and cashier sales placeholders only (zero financial KPI cards, zero raw ingredients); manually navigate to `/ingredients`, `/recipes`, `/production`, `/reports`, and `/users` → confirm server-rendered **Access Restricted** state on each.
6. **Inactive / Missing Profile:** Deactivate a test user (`status = 'inactive'`) or sign in with an auth user lacking a `public.profiles` row → confirm redirect to `/access-unavailable` (no redirect loop) and confirm clicking **Sign out and return to Sign In** clears the session back to `/login`.
7. **Open-Redirect Check:** Visit `http://localhost:3000/login?next=https://example.com` and sign in → confirm redirect goes strictly to `/dashboard`, never `example.com`.
