# StockWise — Authentication Architecture & Session Guide (Phase 2B)

This guide documents StockWise's Supabase Auth and Next.js 16 App Router authentication architecture implemented in Phase 2B.

---

## 1. Architecture Overview

StockWise enforces defense-in-depth authentication and authorization across **four independent layers**:

1. **Next.js 16 Proxy (`src/proxy.ts` → `src/lib/supabase/proxy.ts`):** Refreshes Supabase SSR auth cookies on incoming requests and redirects unauthenticated visitors away from protected routes to `/login` (with open-redirect protection via `sanitizeRedirectPath`). Proxy is a session-refresh and routing layer — **never** the sole authorization control.
2. **Protected Application Layout (`src/app/(app)/layout.tsx`):** Wraps `<AuthenticatedShell>` in a `<Suspense>` boundary (required for Next.js 16 `cacheComponents: true`) and enforces `requireActiveProfile()` on every request.
3. **Independent Page & Server Action Guards (`src/lib/auth/server.ts`):** Every protected route independently calls `requireRouteAccess("/...")`, and Server Actions / future services call `assertAllowedRoles(...)` to fail closed even if called directly.
4. **PostgreSQL Row Level Security & Column-Level Grants (Phase 2A):** All 12 database tables enforce RLS and financial column revocation using the caller's `authenticated` JWT.

---

## 2. Supabase Client Separation

| Module | Environment | Purpose & Security Boundary |
|---|---|---|
| `src/lib/supabase/config.ts` | Shared | Reads ONLY `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` via Next.js static `process.env.NEXT_PUBLIC_*` access. Defensively rejects secret-key prefixes (`sb_secret_*`, `sbp_*`, `service_role_*`) and legacy JWTs carrying non-`anon` roles (structural misconfiguration guard only, not cryptographic verification). Returns `{ isConfigured: false }` for missing/invalid values so CI and production builds succeed without live secrets and runtime callers fail closed. |
| `src/lib/supabase/browser.ts` | Client (`"use client"`) | Browser `createBrowserClient<Database>` using validated public publishable/anon credentials only. Never imports `SUPABASE_SERVICE_ROLE_KEY`. |
| `src/lib/supabase/server.ts` | Server (`import "server-only"`) | Request-scoped `createServerClient<Database>` backed by `await cookies()` from `next/headers`. Uses validated public credentials + user session cookies only (never `service_role`). |
| `src/lib/supabase/proxy.ts` | Server (`import "server-only"`) | Request/response cookie-syncing `createServerClient<Database>` for `src/proxy.ts`. Captures `@supabase/ssr@0.12+` `setAll(cookiesToSet, headers)` anti-caching headers and preserves both refreshed cookies and `Cache-Control: private, no-cache, no-store, must-revalidate, max-age=0`, `Pragma: no-cache`, `Expires: 0` across normal and redirect responses. |

Normal authenticated application operations **never** use `SUPABASE_SERVICE_ROLE_KEY`.

> **Public Env Security Rule:** Public `NEXT_PUBLIC_*` environment variables are bundled into client JavaScript and **must never** contain private credentials (`SUPABASE_SERVICE_ROLE_KEY`, secret keys, or access tokens) regardless of runtime validation.

---

## 3. Session Lifecycle

1. **Sign In (`/login` → `signInAction` in `src/app/actions/auth.ts`):**
   - Validates `email` and `password` on the server (`validateLoginInput`).
   - Calls `supabase.auth.signInWithPassword(...)`.
   - On failure, returns the generic message `"Invalid email or password."` without disclosing whether an email exists.
   - On success, queries `public.profiles` for the authenticated user under RLS and validates the profile via `validateProfileRecord`.
   - Active valid profile → redirects to the sanitized internal destination (`sanitizeRedirectPath`, defaulting to `/dashboard`).
   - Missing, inactive, or invalid profile → redirects to `/access-unavailable`.
2. **Session Persistence & Refresh:**
   - Stored in HTTP cookies managed by `@supabase/ssr`.
   - `src/proxy.ts` refreshes tokens and verifies authenticity via `supabase.auth.getUser()` (never trusting `getSession()` or client-provided claims).
3. **Server-Side Identity & Profile Verification (`getAuthContext`):**
   - Uses React `cache()` for **single-request deduplication only** (never cached across requests or across users, and never wrapped in `'use cache'` or `'use cache: private'`).
   - Calls `supabase.auth.getUser()` followed by `SELECT id, full_name, role, status FROM public.profiles WHERE id = authUser.id`.
   - Because Phase 2A RLS policy `profiles_select_own_or_owner` requires `status = 'active'` for non-owners (and `is_active_owner()` requires `status = 'active'` for owners), both **missing profiles** and **inactive accounts** return `null` from `public.profiles` without using `service_role` and fail closed to `/access-unavailable`.
   - Account deactivation or role changes take effect immediately on the very next HTTP request.
4. **Sign Out (`signOutAction` & `SignOutButton`):**
   - Invoked from the header `SignOutButton` and from `/access-unavailable`.
   - Calls `supabase.auth.signOut({ scope: "local" })` — **Scope Decision:** `"local"` terminates and clears only the current browser/terminal session without unexpectedly disconnecting the same staff account on another bakery device, while revoking the current refresh token and clearing auth cookies cleanly via `@supabase/ssr` (never manually deleting unrelated cookies).
   - **Error Handling & Retry:** Checks `{ error }` returned by Supabase Auth and unconfigured client state. If sign-out fails, `signOutAction` does **not** redirect to `/login` (preventing false logout or redirect loops); instead it returns a safe error message rendered via `role="alert"` with a `"Retry sign out"` action. Only a confirmed successful sign-out redirects to `/login`.

---

## 4. Next.js 16 Cache Components & Partial Prefetching Compatibility

`next.config.ts` keeps both `cacheComponents: true` and `partialPrefetching: true` enabled:
- All cookie-reading Server Components (`(app)/layout.tsx`, `/login`, `/access-unavailable`, `/dashboard`, and all 7 protected module pages) isolate dynamic auth reads inside explicit `<Suspense>` boundaries.
- No authenticated identity, role, or user-specific data is placed in shared caches (`'use cache'`) or statically prerendered as private user data.
- Redirect loops are prevented by keeping `/login` and `/access-unavailable` outside the `(app)` layout and only redirecting `/login` → `/dashboard` when **both** a verified session AND a valid active profile exist.

---

## 5. Environment Variable Handling (Local vs. Hosted)

Required public variables in `.env.local` (never committed):
- `NEXT_PUBLIC_SUPABASE_URL` — Local stack: `http://127.0.0.1:55321`; Hosted: your Supabase project URL.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — Public anon key from `npx supabase status` (local) or Supabase Dashboard → Project Settings → API (hosted).
- `NEXT_PUBLIC_APP_URL` — Local: `http://localhost:3000`.

Hosted Supabase Auth configuration requirements:
- **Email/Password provider:** Enabled.
- **Allow new users to sign up (public registration):** Disabled.
- **Site URL & Redirect URLs:** Set to your deployment origin (e.g., `http://localhost:3000` for local testing).

---

## 6. Security Limitations (Phase 2B Scope)

- Password recovery / forgot-password email flows, MFA, social OAuth, and staff CRUD UI are intentionally excluded from Phase 2B.
- Because `public.profiles` RLS hides inactive profiles from `authenticated`, inactive and missing profiles intentionally receive the same safe generic access-unavailable message (avoiding account-state leakage and avoiding `service_role` in regular requests).
- Business pages (`/ingredients`, `/products`, `/recipes`, `/production`, `/sales`, `/reports`, `/users`) remain role-gated placeholders until Phases 3 and 4.
