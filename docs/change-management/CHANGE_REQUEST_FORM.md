# StockWise — Change Request Form

**Document Purpose:** Standardized formal intake form for proposing, reviewing, approving, and tracking any scope, functional, architectural, database, security, or operational change to StockWise after baseline completion.

> **Governance Rule:** No proposed change may enter implementation until a completed Change Request Form and Change Impact Assessment (`CHANGE_IMPACT_ASSESSMENT.md`) have been reviewed and **explicitly approved** by the Development Lead.

---

## 1. Change Request Status Lifecycle

Every Change Request follows this controlled 9-state lifecycle:

1. **`Draft`** — Change is being drafted or captured as a candidate; **not submitted and not approved**.
2. **`Submitted`** — Completed form submitted for formal review.
3. **`Under Review`** — Development Lead is evaluating business value, priority, and Change Impact Assessment.
4. **`Approved`** — Formally authorized by the Development Lead to update the backlog and schedule implementation.
5. **`Rejected`** — Declined; will not be implemented (decision rationale recorded).
6. **`Deferred`** — Valid idea postponed to a future release/phase outside the current scope.
7. **`Implemented`** — Approved change has been coded/configured on a feature branch.
8. **`Verified`** — Automated quality gates, regression tests, and QA verification completed (`docs/qa/PHASE_5_5_QA_REPORT.md` template).
9. **`Closed`** — Documentation updated, merged/released, and Change Register finalized.

---

## 2. Blank Change Request Form Template

| # | Field | Entry |
|---|---|---|
| 1 | **Change Request ID** | `CR-XXX` |
| 2 | **Request Date** | `YYYY-MM-DD` |
| 3 | **Requester** | `<Name / Role>` |
| 4 | **Change Title** | `<Concise imperative title>` |
| 5 | **Description of Requested Change** | `<Detailed description of what is requested>` |
| 6 | **Business Justification** | `<Why this change matters for StockWise bakery UMKM operations>` |
| 7 | **Problem or Opportunity** | `<Current operational gap, defect, or improvement opportunity>` |
| 8 | **Current Behavior** | `<Verified current system behavior citing actual files/routes>` |
| 9 | **Proposed Behavior** | `<Expected behavior after change is implemented>` |
| 10 | **Scope Affected** | `<Modules, routes, services, database objects, documentation>` |
| 11 | **Priority** | `<Critical / High / Medium / Low>` |
| 12 | **Requested Completion Date** | `YYYY-MM-DD` |
| 13 | **Supporting Evidence** | `<Links to QA reports, defect logs, specs, or audit findings>` |
| 14 | **Acceptance Criteria** | `<Measurable pass/fail criteria including RBAC, data integrity, and QA gates>` |
| 15 | **Approval Status** | `Draft` *(must never be set to `Approved` without Development Lead sign-off)* |
| 16 | **Decision & Reviewer** | `Pending — Development Lead` |
| 17 | **Implementation Reference** | `N/A (Not Approved)` *(branch, commit SHA, PR, or migration once approved & implemented)* |

---

## 3. Proposed Candidate Change Request (Reference Only — NOT APPROVED)

> **IMPORTANT NOTICE:** As of Phase 5.6 (2026-12-02), **zero Change Requests have been formally submitted or approved**. The entry below is recorded strictly as a **`Draft` / `NOT APPROVED`** candidate derived from verified repository evidence (`docs/PROJECT_SPEC.md` §9, `src/app/(app)/users/page.tsx`, `docs/qa/PHASE_5_5_QA_REPORT.md`). No implementation is authorized.

| # | Field | Entry |
|---|---|---|
| 1 | **Change Request ID** | `CR-001` *(Proposed Candidate — NOT APPROVED)* |
| 2 | **Request Date** | `2026-12-02` |
| 3 | **Requester** | `QA & Architecture Audit (Phase 5.5–5.6)` |
| 4 | **Change Title** | `Owner Staff Management UI (/users) for Profile Listing and Account Activation/Deactivation` |
| 5 | **Description of Requested Change** | Replace the placeholder `UnavailableState` on `/users` with an Owner-only Staff Management view allowing active Owners to list existing `public.profiles`, update staff roles/statuses (`active`/`inactive`), and inspect account activation state without direct SQL Editor access. |
| 6 | **Business Justification** | Allows a bakery Owner to deactivate a departing cashier or baker immediately through the web UI rather than opening Supabase Studio SQL Editor, reducing operational friction and human error. |
| 7 | **Problem or Opportunity** | `/users` is currently route-guarded to Owner only (`src/app/(app)/users/page.tsx`) but renders an intentional placeholder (`Staff management interface is not active yet`). Staff deactivation currently requires manual SQL per `docs/authentication/ACCOUNT_PROVISIONING.md` §3. |
| 8 | **Current Behavior** | Navigating to `/users` as an active Owner displays `PlaceholderBanner` + `UnavailableState`. Cashiers and Production Staff receive `AccessDeniedState`. Account provisioning and deactivation are performed manually via Supabase Studio / SQL Editor or `npm run seed:local-users` (local dev only). |
| 9 | **Proposed Behavior** | Active Owners see a read-only staff directory from `public.profiles` and can safely deactivate/reactivate non-self accounts via a hardened Owner-only PostgreSQL RPC (`SECURITY DEFINER`, `SET search_path = ''`, preventing self-deactivation of the last active Owner). |
| 10 | **Scope Affected** | `/users` route, new `src/services/users.ts`, `src/app/actions/users.ts`, `src/components/users/*`, additive PostgreSQL RPC migration (no new tables), pgTAP + Vitest tests, `docs/PROJECT_SPEC.md`, `docs/authentication/ACCOUNT_PROVISIONING.md`. |
| 11 | **Priority** | `Medium` *(Post-MVP / Should-Have candidate; MoSCoW priority NOT altered without approval)* |
| 12 | **Requested Completion Date** | `TBD (Pending Development Lead prioritization)` |
| 13 | **Supporting Evidence** | `src/app/(app)/users/page.tsx`, `docs/PROJECT_SPEC.md` §9 ("Intentionally Not Implemented Yet: Staff Management CRUD UI/operations"), `docs/authentication/ACCOUNT_PROVISIONING.md` §3, `docs/qa/PHASE_5_5_QA_REPORT.md` §C. |
| 14 | **Acceptance Criteria** | (1) Active Owner can list `public.profiles`; (2) Cashier/Production Staff/Inactive/Anon receive `42501` at DB and `AccessDeniedState` in UI; (3) Last active Owner cannot self-deactivate; (4) `ON DELETE RESTRICT` preserved (zero hard deletes); (5) `tsc`, `eslint`, Vitest, pgTAP, and `next build` pass. |
| 15 | **Approval Status** | **`Draft` (NOT APPROVED)** |
| 16 | **Decision & Reviewer** | `Pending — Awaiting Development Lead review` |
| 17 | **Implementation Reference** | `Not Implemented (Not Approved)` |
