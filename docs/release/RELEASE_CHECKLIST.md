# StockWise — Release Readiness Checklist (`v1.0.0-rc1`)

**Branch:** `feature/reports-analytics`  
**Audit Date:** 2026-12-02  
**Allowed Statuses:** `PASS` | `FAIL` | `PENDING` | `BLOCKED` | `NOT APPLICABLE`

---

| # | Check | Status | Evidence / Notes |
|---|---|---|---|
| 1 | [x] **Code and branch audit** | **PASS** | Branch `feature/reports-analytics` audited; clean `git diff --check`; zero unrelated modules modified. Note: changes are uncommitted and must be committed & merged to `develop`/`main` before production deployment. |
| 2 | [x] **Build validation** | **PASS (Local Dev Shell) / BLOCKED (Agent Sandbox)** | Local `npm run build` verified PASS by Development Lead in Phase 5.5 (zero code modified in Phases 5.6–5.7). Agent sandbox hits known Windows Turbopack CSS worker IPC error. |
| 3 | [x] **TypeScript validation** | **PASS** | `npx tsc --noEmit` — 0 errors (verified Phase 5.5 & 5.7). |
| 4 | [x] **Lint validation** | **PASS** | `npm run lint` (`eslint`) — 0 errors, 0 warnings (verified Phase 5.5 & 5.7). |
| 5 | [x] **Automated testing** | **PASS** | `npm test` (25 files, 202/202 PASS) + `npx supabase test db` (8 suites, 421/421 PASS). |
| 6 | [x] **Integration testing** | **PASS** | `npm run test:integration` (1 file, 5/5 PASS against local Supabase Auth + RLS). |
| 7 | [x] **Security review** | **PASS** | Zero `service_role` in `src/`; `.env.local` & `.env.local.users` gitignored; 3-layer RBAC + RLS + financial column isolation verified; CSV formula-injection neutralization verified. |
| 8 | [x] **Environment configuration** | **PASS (Documented) / PENDING (Prod Values)** | `docs/release/ENVIRONMENT_CONFIGURATION.md` complete; production env vars must be configured in hosting provider during Gate 2. |
| 9 | [x] **Database readiness** | **PASS (Plan Ready)** | All 10 local migrations verified (`421/421` pgTAP); `docs/release/DATABASE_DEPLOYMENT_PLAN.md` complete. |
| 10 | [ ] **Migration approval (Gate 1)** | **BLOCKED (Awaiting Approval)** | Hosted Supabase Migrations 6–10 (`npx supabase db push`) require explicit Development Lead approval and pre-push snapshot backup. |
| 11 | [ ] **Deployment provider readiness (Gate 2)** | **PENDING** | No `vercel.json` or `.vercel` project link exists yet; Vercel project creation, Node 22 runtime, and domain/redirect setup require manual account action. |
| 12 | [ ] **Production environment validation** | **PENDING** | Cannot be executed until Gate 1 (hosted DB) and Gate 2 (Vercel production deployment) complete. |
| 13 | [ ] **Production smoke testing** | **PENDING** | Never executed yet — must run against live production URL after Gate 2 deployment (`docs/release/DEPLOYMENT_PROCEDURE.md` §7–§14). |
| 14 | [x] **Role-based access testing (Local)** | **PASS (Local) / PENDING (Prod)** | Owner, Production Staff, and Cashier walkthroughs verified PASS locally in Phase 5.5; repeat on production post-deploy. |
| 15 | [x] **Release notes** | **PASS** | `docs/release/RELEASE_NOTES.md` complete (`CR-001` accurately marked Draft/Deferred). |
| 16 | [ ] **User Manual availability** | **PENDING** | Technical module docs exist under `docs/`, while an end-user bakery operations manual is not yet created (planned for final documentation / handover). |
| 17 | [x] **Rollback plan** | **PASS** | `docs/release/ROLLBACK_PLAN.md` complete (non-destructive forward-fix & snapshot recovery). |
| 18 | [ ] **Final Development Lead approval** | **PENDING** | Awaiting Development Lead sign-off on Phase 5.7, Git merge, Gate 1 (`db push`), and Gate 2 (production deploy). |
