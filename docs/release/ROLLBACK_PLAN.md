# StockWise — Release Rollback & Recovery Plan

**Document Purpose:** Safe, non-destructive rollback procedure for StockWise application deployments, environment changes, and database migrations.

> **Database Safety Invariant:** NEVER execute `npx supabase db reset`, `DROP TABLE`, or `TRUNCATE` on hosted or persistent databases during rollback.

---

## 1. Rollback Triggers
Initiate rollback immediately if any of the following occur post-deployment:
- **Critical Security / RBAC Failure:** Unauthorized access to `/reports`, financial metrics, or cross-user data leakage.
- **Authentication Failure:** Valid active staff accounts cannot sign in or are stuck in redirect loops.
- **Transactional Integrity Failure:** Stock deductions, `confirm_production`, or `complete_sale` fail or produce inconsistent balances.
- **Availability Failure:** Persistent `5xx` errors or broken production bundle on Vercel.

---

## 2. Application Rollback Procedure (Vercel — Instant)
1. Open **Vercel Dashboard → StockWise Project → Deployments**.
2. Locate the last known-good Production deployment.
3. Click **⋯ → Instant Rollback** (or **Promote to Production**).
4. Verify traffic routes back to the previous deployment within seconds.
5. In Git, revert the faulty merge commit on `main` via a clean `git revert -m 1 <merge-sha>` PR (never force-push `main`).

---

## 3. Environment Configuration Recovery
- If a bad `NEXT_PUBLIC_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` was entered:
  1. Restore the verified values in Vercel → Project Settings → Environment Variables.
  2. Trigger a fresh production redeploy (because `NEXT_PUBLIC_*` values are inlined at build time).
  3. Confirm Supabase Dashboard → Authentication → URL Configuration still matches the production origin.

---

## 4. Database Recovery Considerations (Non-Destructive)
- **Additive Migrations (Migrations 6–10):**
  - Migrations 6–10 only add RPCs, indexes, and nullable/defaulted columns (`recipe_items.batch_output_quantity`, `recipe_items.is_active`). They do **not** drop or alter existing tables or historical transaction data.
  - Because they are backward-compatible with Migrations 1–5, rolling back the Next.js application generally does **not** require touching the database.
- **If a Database RPC Defect Is Found:**
  1. Author a reviewed **forward-fix migration** (`npx supabase migration new fix_<issue>`) correcting the RPC via `CREATE OR REPLACE FUNCTION ...`.
  2. Test locally with `npx supabase migration up --local` and `npx supabase test db` (all 8+ pgTAP suites).
  3. Dry-run and push after Development Lead approval (`npx supabase db push --dry-run` → `npx supabase db push`).
- **Severe / Irreversible Data Corruption (Last Resort):**
  - Restore from the mandatory pre-deployment snapshot via **Supabase Dashboard → Database → Backups** after halting incoming application traffic.

---

## 5. Data Integrity & Authentication Recovery
- Historical ledger tables (`ingredient_movements`, `product_movements`, `production_batches`, `production_consumptions`, `sales`, `sale_items`) are immutable (`BEFORE UPDATE OR DELETE` triggers) and protected by `ON DELETE RESTRICT` foreign keys.
- Verify `auth.users` and `public.profiles` counts and active Owner access remain intact after any recovery action.
- If a session cookie mismatch occurs after rollback, instruct affected users to sign out and sign back in at `/login`.

---

## 6. Post-Rollback Validation
1. Confirm `/login` loads and an active Owner can authenticate.
2. Confirm `/dashboard` renders without `5xx` errors and RBAC denies unauthorized routes.
3. Confirm Vercel Runtime Logs and Supabase Postgres Logs show normal error rates.

---

## 7. Responsible Roles & Communication
- **Incident Commander / Approver:** Development Lead / Project Owner.
- **Executor:** Release Engineer / Assigned Developer.
- **Communication:** Log incident timestamp, trigger, rollback SHA, and root cause in `docs/qa/PHASE_5_5_QA_REPORT.md` (Defect Log) and open a formal Change Request if a scope/design fix is required.
