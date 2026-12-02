# StockWise — Backlog & MoSCoW Change Traceability

**Document Purpose:** Traces proposed and approved Change Requests against StockWise's baseline MVP backlog and MoSCoW priorities without silently modifying existing scope or priorities.

> **Governance Statement (Phase 5.6 — 2026-12-02):**
> - **Zero approved scope Change Requests exist** as of Phase 5.6.
> - Existing baseline scope and MoSCoW priorities (grounded in `docs/PROJECT_SPEC.md` §3, §7, and §9) remain **100% unchanged**.
> - Any proposed candidate below is explicitly labeled **`NOT APPROVED`** and has **not** altered the approved backlog.

---

## 1. Approved Baseline MVP Traceability (Unchanged by Phase 5.6)

| Change Request ID | Requirement / Backlog Item | MoSCoW Priority | Affected Module | Business Justification | Approval Status | Implementation Status | Testing Reference |
|---|---|---|---|---|---|---|---|
| *Baseline (No CR)* | Role-based Auth & Server-Enforced RBAC (Owner, Production Staff, Cashier) | **Must Have** | Auth / RBAC | Enforce closed staff-only access and financial isolation | Baseline Approved | **Implemented & Verified** (Phase 2B) | `tests/integration/supabase-auth-rbac.integration.test.ts`, pgTAP Suites 2–3 |
| *Baseline (No CR)* | Raw Ingredient Catalog, Stock Intake, Stock Adjustment & Movement History | **Must Have** | Ingredients / Movements | Track raw material levels, low-stock alerts, and weighted-average cost | Baseline Approved | **Implemented & Verified** (Phases 3A–3C) | `tests/unit/ingredients-*.test.ts`, `stock-*.test.ts`, `movements-*.test.ts`, pgTAP Suite 4 |
| *Baseline (No CR)* | Finished Product Catalog & Per-Unit Recipe Management | **Must Have** | Products / Recipes | Separate finished goods from raw ingredients and define production formulas | Baseline Approved | **Implemented & Verified** (Phases 3D–3E) | `tests/unit/products-*.test.ts`, `recipes-*.test.ts`, pgTAP Suite 5 |
| *Baseline (No CR)* | Atomic Production Batch Recording (`confirm_production`) | **Must Have** | Production | Deduct ingredients and increment finished goods atomically with costing | Baseline Approved | **Implemented & Verified** (Phase 3F) | `tests/unit/production-*.test.ts`, pgTAP Suite 6 (30 assertions) |
| *Baseline (No CR)* | Atomic Sales / POS (`complete_sale`), History & Printable Operational Receipt | **Must Have** | Sales / POS | Deduct finished goods only, capture revenue/COGS snapshots, isolate Cashier | Baseline Approved | **Implemented & Verified** (Phase 4) | `tests/unit/sales-*.test.ts`, pgTAP Suite 7 (32 assertions) |
| *Baseline (No CR)* | Owner-Only Reports & Analytics (`/reports`) + Safe CSV Export | **Must Have** | Reports & Analytics | Provide WIB date-filtered revenue, recorded COGS, Estimated Gross Profit, inventory & production insights | Baseline Approved | **Implemented & Verified** (Phases 5.1–5.3) | `tests/unit/reports-*.test.ts`, pgTAP Suite 8 (42 assertions) |
| *Baseline (No CR)* | Live Role-Scoped Dashboard (`/dashboard`) & Visibility-Aware Refresh | **Should Have** | Dashboard | Give Owner, Baker, and Cashier live operational visibility with zero financial leaks | Baseline Approved | **Implemented & Verified** (Phase 5.4) | `tests/unit/dashboard-*.test.ts`, `docs/qa/PHASE_5_5_QA_REPORT.md` |

---

## 2. Proposed / Unapproved Candidate Change Requests (NOT IN APPROVED BACKLOG)

| Change Request ID | Requirement / Backlog Item | MoSCoW Priority (Unchanged) | Affected Module | Business Justification | Approval Status | Implementation Status | Testing Reference |
|---|---|---|---|---|---|---|---|
| **`CR-001`** *(Candidate)* | Owner Staff Management UI (`/users`) for profile directory & safe soft deactivation | **Could Have / Post-MVP** *(Not altered)* | User Management (`/users`) | Reduce manual SQL Editor usage for routine staff deactivation while preserving `ON DELETE RESTRICT` audit trails | **`Draft` — NOT APPROVED** | **Not Implemented** | `N/A (Pending Approval)` — planned pgTAP Suite 9 + Vitest suite if approved |

---

## 3. Explicitly Out-of-Scope Items (`Won't Have` for Current MVP — `docs/PROJECT_SPEC.md` §7)
The following items remain explicitly outside MVP scope and have **no** active Change Requests:
- Payment gateway integration
- Operating expense tracking and Net Profit accounting
- AI demand forecasting or automated purchasing
- Multi-location bakery management
- Customer CRM or loyalty programs
- Public self-registration, password recovery, MFA, or social login
