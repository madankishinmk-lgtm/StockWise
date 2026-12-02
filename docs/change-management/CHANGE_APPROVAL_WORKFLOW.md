# StockWise — Change Evaluation and Approval Workflow

**Document Purpose:** Defines the mandatory 10-step governance workflow controlling how every proposed change to StockWise is evaluated, assessed for impact, approved or rejected, implemented, verified, and closed.

> **Mandatory Gate:** Implementation **CANNOT** begin before **Step 5 (Development Lead Decision Recorded as `Approved`)**. Unapproved changes must remain in `Draft`, `Submitted`, `Under Review`, `Deferred`, or `Rejected` status.

---

## 1. End-to-End 10-Step Change Workflow

```mermaid
flowchart TD
    S1["1. Change Request Submitted (CHANGE_REQUEST_FORM.md)"] --> S2["2. Request Reviewed for Completeness"]
    S2 --> S3["3. Impact Assessment Completed (CHANGE_IMPACT_ASSESSMENT.md)"]
    S3 --> S4["4. Priority & Risk Evaluated"]
    S4 --> S5["5. Development Lead Decision Recorded"]
    S5 -->|Approved| S6["6. Backlog & Traceability Updated (CHANGE_TRACEABILITY.md)"]
    S5 -->|Rejected / Deferred| END1["Recorded in CHANGE_REGISTER.md (No Implementation)"]
    S6 --> S7["7. Implementation Scheduled on Feature Branch"]
    S7 --> S8["8. Testing & Regression Verification (Vitest, pgTAP, QA Template)"]
    S8 --> S9["9. Documentation Updated (Specs, Runbooks, Defect Log)"]
    S9 --> S10["10. Change Request Closed in CHANGE_REGISTER.md"]
```

---

## 2. Step-by-Step Governance Responsibilities

| Step | Stage | Responsible Role | Required Artifact / Action | Exit Gate |
|---|---|---|---|---|
| **1** | **Change Request Submitted** | Requester (Owner, Developer, QA, or Stakeholder) | Complete all 17 fields of `CHANGE_REQUEST_FORM.md` and log entry as `Submitted` in `CHANGE_REGISTER.md`. | Unique `CR-XXX` assigned; current vs. proposed behavior verified against repo. |
| **2** | **Request Reviewed** | Development Lead | Verify scope clarity, business justification, and absence of duplication with existing modules or defects. | Status updated to `Under Review` (or returned to `Draft` if incomplete). |
| **3** | **Impact Assessment Completed** | Architect / Senior Engineer | Complete all 16 impact dimensions in `CHANGE_IMPACT_ASSESSMENT.md` (business, scope, DB, RLS/RBAC, UI, testing, rollback). | Every impacted component has severity (`Low`/`Medium`/`High`/`Critical`), mitigation, and validation method. |
| **4** | **Priority Evaluated** | Development Lead | Evaluate priority (`Critical`/`High`/`Medium`/`Low`) and MoSCoW alignment against active sprint capacity and delivery deadlines. | Priority and release target confirmed. |
| **5** | **Development Lead Decision Recorded** | Development Lead | Record explicit decision (`Approved`, `Rejected`, or `Deferred`) with rationale in `CHANGE_REQUEST_FORM.md` and `CHANGE_REGISTER.md`. | **HARD IMPLEMENTATION GATE:** Code work is strictly prohibited unless status = `Approved`. |
| **6** | **Backlog Updated (If Approved)** | Development Lead | Update `CHANGE_TRACEABILITY.md` and project backlog/MoSCoW tracking **only** for `Approved` CRs. | Traceability row linked to backlog item and target milestone. |
| **7** | **Implementation Scheduled** | Engineering Team | Implement on an isolated feature branch following StockWise architecture (`server-only` services, additive migrations via `npx supabase migration up --local`, zero `db reset`). | Status updated to `Implemented`; commit/branch reference recorded. |
| **8** | **Testing & Verification Performed** | QA / Engineering Team | Execute unit tests (`npm test`), integration tests (`npm run test:integration`), pgTAP (`npx supabase test db`), `tsc --noEmit`, `eslint`, `npm run build`, and Testing Scenario Template (`docs/qa/PHASE_5_5_QA_REPORT.md`). | All quality gates pass; status updated to `Verified`. |
| **9** | **Documentation Updated** | Engineering / QA | Update `docs/PROJECT_SPEC.md`, module docs, `docs/qa/` defect/test records, and `CHANGE_TRACEABILITY.md`. | All links and specs reflect verified post-change state. |
| **10** | **Change Request Closed** | Development Lead | Confirm PR merge / release readiness and update status to `Closed` in `CHANGE_REQUEST_FORM.md` and `CHANGE_REGISTER.md`. | Full audit trail archived from request to closure. |

---

## 3. Emergency / Security Defect Fast-Track Rule
- Security vulnerabilities (`42501` bypasses, RLS leaks, credential exposure) or Critical data-integrity defects still require **Step 3 (targeted Impact Assessment)** and **Step 5 (explicit Development Lead approval)** before merge, plus mandatory regression tests in Vitest and/or pgTAP.
- **Database Safety Invariant:** Under no circumstances may a Change Request workflow execute `npx supabase db reset` on a persistent local database containing development Auth users/profiles without explicit user approval (per `AGENTS.md` and `docs/database/MIGRATION_GUIDE.md`).
