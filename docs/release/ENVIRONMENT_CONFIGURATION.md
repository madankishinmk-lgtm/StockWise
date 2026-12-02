# StockWise — Environment Configuration Guide

**Document Purpose:** Authoritative inventory of all environment variables used by StockWise across local development, CI, preview, and production deployments.

> **Security Rule:** Never commit `.env.local` or `.env.local.users` to Git. Never place `service_role`, `sb_secret_*`, or `sbp_*` keys into any `NEXT_PUBLIC_*` variable. Zero real secret values appear in this document.

---

## 1. Environment Variable Inventory (Verified Against Source Code)

| Variable Name | Exposure | Required in Prod? | Consumed By | Purpose & Validation Rules |
|---|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | **Public** (Browser + Server) | **Yes** | `src/lib/supabase/config.ts` (`getSupabaseEnv`) | Target Supabase API URL (`http://127.0.0.1:55321` locally; `https://<project-ref>.supabase.co` in hosted environments). Must be valid `http:` or `https:` URL; placeholder values fail closed (`isConfigured: false`). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Public** (Browser + Server) | **Yes** | `src/lib/supabase/config.ts` (`getSupabaseEnv`) | Supabase public anonymous (`anon` JWT) or publishable (`sb_publishable_*`) key. `isPrivilegedOrSecretSupabaseKey()` explicitly rejects `sb_secret_*`, `sbp_*`, `service_role_*`, and non-`anon` JWTs. |
| `NEXT_PUBLIC_APP_URL` | **Public** (Reference) | **Recommended** | `.env.example` / Auth redirect reference | Canonical application origin (`http://localhost:3000` locally; `https://<your-domain>` in production). Must match Supabase Auth **Site URL** and **Additional Redirect URLs**. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-Only (Secret)** | **No** *(Do NOT set in Next.js runtime unless an explicit server script needs it)* | Not imported anywhere in `src/` | StockWise application code runs 100% under user JWT + PostgreSQL RLS via `createSupabaseServerClient()`. Never prefix with `NEXT_PUBLIC_` and never expose to browser bundles. |
| `LOCAL_SEED_OWNER_*`, `LOCAL_SEED_CASHIER_*`, `LOCAL_SEED_PRODUCTION_*` | **Local-Dev Only (Secret)** | **No (Prohibited in Prod)** | `scripts/seed-local-users.ts` (`.env.local.users`) | Local-only fictional credentials for `npm run seed:local-users`. Script strictly refuses execution on any non-loopback or hosted Supabase URL. |
| `NEXT_TELEMETRY_DISABLED` | **Build / CI Only** | Optional (`"1"`) | `.github/workflows/ci.yml` | Disables Next.js build telemetry in CI. |

---

## 2. Git & Security Verification Findings (Phase 5.7 Audit)
- `git ls-files '.env*'` confirms **only** `.env.example` and `.env.local.users.example` are tracked in Git.
- `.gitignore` ignores all `.env*` files except the two placeholder templates (`!.env.example`, `!.env.local.users.example`).
- Codebase scan of `src/**/*.{ts,tsx}` confirms **zero** runtime references to `SUPABASE_SERVICE_ROLE_KEY` or `service_role`.
- `src/lib/supabase/config.ts` fails closed (`isConfigured: false`) during static builds or CI runs without live credentials, preventing accidental credential fabrication.

---

## 3. Configuration Instructions by Environment

### A. Local Development (`.env.local`)
1. Start local Docker Supabase: `npx supabase start`.
2. Copy `.env.example` to `.env.local`.
3. Set `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55321` and `NEXT_PUBLIC_SUPABASE_ANON_KEY=<local anon key from npx supabase status>`.
4. Set `NEXT_PUBLIC_APP_URL=http://localhost:3000`.
5. For local auth bootstrap, copy `.env.local.users.example` to `.env.local.users`, replace placeholder passwords, and run `npm run seed:local-users`.

### B. Preview / Production Hosting (e.g., Vercel)
1. Configure **only** the public runtime variables in the hosting provider's Environment Variables dashboard (separate values for Preview vs. Production if using separate Supabase projects):
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://<hosted-project-ref>.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = `<hosted project anon/publishable key>`
   - `NEXT_PUBLIC_APP_URL` = `https://<production-domain>`
2. In **Hosted Supabase Dashboard → Authentication → URL Configuration**:
   - Set **Site URL** to `https://<production-domain>`.
   - Add `https://<production-domain>/**` (and preview URLs if applicable) to **Redirect URLs**.
   - Confirm **Allow new users to sign up** is **OFF** (`enable_signup: false` parity).
3. Do **not** add `SUPABASE_SERVICE_ROLE_KEY` or `LOCAL_SEED_*` variables to Vercel production runtime.
