# StockWise — Data Dictionary & Financial Precision Specification

This document specifies every custom enum type, table column, constraint, rounding rule, and future atomic transaction dependency in the StockWise PostgreSQL schema (`supabase/migrations/`).

---

## 1. Custom PostgreSQL ENUM Types

| Type Name | Allowed Values | Purpose |
|---|---|---|
| `public.user_role` | `'owner'`, `'production_staff'`, `'cashier'` | Standardized RBAC role identifiers across database and application. |
| `public.account_status` | `'active'`, `'inactive'` | Controls staff account access; inactive users are blocked by RLS. |
| `public.base_unit` | `'g'`, `'ml'`, `'pcs'` | Canonical measurement unit for raw ingredients (grams, milliliters, pieces). |
| `public.ingredient_movement_type` | `'stock_in'`, `'production_consumption'`, `'adjustment_in'`, `'adjustment_out'` | Valid raw ingredient stock movement categories and signed directions. |
| `public.product_movement_type` | `'production_output'`, `'sale_deduction'`, `'adjustment_in'`, `'adjustment_out'` | Valid finished product stock movement categories and signed directions. |

---

## 2. Financial Precision, Currency & Weighted-Average Costing Rules

- **Business Currency:** Indonesian Rupiah (**IDR**).
- **Exact Numeric Types (No IEEE-754 Floats) & Explicit Finite Checks:**
  - **Monetary totals & prices:** `numeric(16, 2)` (up to `99,999,999,999,999.99` IDR, 2 decimal places).
  - **Weighted-average unit cost snapshots:** `numeric(16, 4)` (4 decimal places to preserve per-gram/per-milliliter IDR precision and minimize cumulative rounding drift).
  - **Raw ingredient quantities:** `numeric(14, 3)` (3 decimal places in canonical `base_unit`).
  - **Finished product quantities:** `integer` (indivisible bakery units such as loaves, croissants, or rolls).
  - **Special Numeric Rejection (Migration 4):** PostgreSQL `NUMERIC` accepts `'NaN'`, `'Infinity'`, and `'-Infinity'` (and sorts `'NaN'` greater than all finite numbers, causing `> 0` / `>= 0` checks to pass). Every single `NUMERIC` column (all 28 across 11 tables) has an explicit finite `CHECK` constraint rejecting `'NaN'`, `'Infinity'`, and `'-Infinity'` while preserving valid zero values where allowed.
- **Generated Database Types vs. Domain Exact Decimal Strategy:**
  - **Generated Types (`src/types/database.ts`):** Auto-generated directly from PostgreSQL by Supabase CLI (`npx supabase gen types typescript --local`). Because PostgREST serializes PostgreSQL `NUMERIC` columns as JSON numbers, the generated types accurately type those columns as JavaScript `number`. **Do not manually edit `src/types/database.ts` to misrepresent the wire format.**
  - **Why `String(parsedNumber)` Does NOT Restore Precision:** Once PostgREST returns a JSON number and `JSON.parse()` parses it into an IEEE-754 binary double (`number`), values above `Number.MAX_SAFE_INTEGER` (2^53 - 1) or fractional decimal representations may already have lost exact precision; converting that `number` back to a `string` cannot recover lost digits.
  - **Authoritative Database Arithmetic:** All weighted-average costing, rounding (`ROUND(..., 2)` / `ROUND(..., 4)`), zero-stock residual absorption, line revenue/COGS, and financial aggregations MUST run inside PostgreSQL using exact `NUMERIC` arithmetic.
  - **Exact Decimal Transfer Boundary (`DecimalString`):** Application domain types in `src/types/index.ts` use `DecimalString` (`string`) at financial boundaries. Future transactional and reporting RPCs that transfer authoritative financial totals or unit costs to TypeScript must explicitly return formatted base-10 `text` columns (e.g., `total_revenue::text` or `to_char(..., 'FM999999999999990.00')`) so exact decimal strings cross JSON untouched without IEEE-754 parsing.
- **Weighted-Average Costing & Rounding Rules:**
  1. **Weighted-Average Unit Cost:** Computed in PostgreSQL as `ROUND(total_value / quantity_on_hand, 4)` when `quantity_on_hand > 0`, and `0.0000` when `quantity_on_hand = 0`.
  2. **Stock In / Production Output:** `new_quantity = old_quantity + added_qty`; `new_value = old_value + added_value` (exact `numeric(16, 2)` addition).
  3. **Consumption / Sale Deduction (Partial Stock):** `line_cost = ROUND(deducted_qty * weighted_avg_unit_cost, 2)` using PostgreSQL `ROUND` (standard half-away-from-zero for `NUMERIC`).
  4. **Zero-Stock & Remaining-Value Rule (Full Depletion):** When a deduction brings `quantity_on_hand` to exactly `0`, the movement consumes the **entire remaining `total_value`** (`value_change = -value_before`, `value_after = 0.00`). This absorbs any sub-cent rounding residual into the final depletion line and strictly enforces the database `CHECK (quantity_on_hand > 0 OR total_value = 0)` invariant so orphan monetary value can never remain on zero stock.
  5. **Estimated Gross Profit:** Defined strictly as `total_revenue - total_cogs`. Operating expenses (rent, utilities, payroll, overhead) are excluded from MVP scope; estimated gross profit must never be described as net profit.

### Phase-by-Phase Financial Precision Implementation Plan

| Phase | Exact Precision Responsibilities |
|---|---|
| **Phase 3 (Production & Sales Transactions)** | Implement `confirm_production`, `complete_sale`, and ingredient intake/adjustment strictly as PostgreSQL `SECURITY DEFINER` RPCs using exact `NUMERIC` arithmetic, deterministic `FOR UPDATE` locking, zero-stock residual absorption, and returning exact `text` decimal strings for financial summaries. |
| **Phase 4 (Dashboard & Financial Reports)** | Perform all revenue, recorded COGS, estimated gross profit (`total_revenue - total_cogs`), and inventory valuation aggregations inside owner-only PostgreSQL RPCs using `NUMERIC`, returning exact decimal strings for tables/KPIs and validated chart-ready series. |
| **Phase 5 (Testing, CI/CD & Deployment Hardening)** | Add automated tests verifying rounding edge cases, sub-cent residual absorption at full stock depletion, non-finite rejection, concurrency/idempotency, and CI database migration + pgTAP execution. |
| **Phase 6 (Operations & Maintenance)** | Preserve forward-only migration discipline, run periodic balance-to-ledger reconciliation queries (`*_stock_balances` vs. summed `*_movements`), and maintain exact decimal string serialization for any future exports or external accounting integrations. |

---

## 3. Table-by-Table Column Reference (12 Application Tables)

### 3.1 `public.profiles`
| Column | Data Type | Nullable | Default | Constraints | Business Purpose |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | — | `PK`, `FK -> auth.users(id) ON DELETE RESTRICT` | 1:1 staff identity matching Supabase Auth user ID. |
| `full_name` | `text` | NO | — | `CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 120)` | Staff member display name. |
| `role` | `public.user_role` | NO | — | `ENUM ('owner','production_staff','cashier')` | Authoritative database-side RBAC role. |
| `status` | `public.account_status` | NO | `'active'` | `ENUM ('active','inactive')` | Active/inactive state enforced by all RLS policies. |
| `created_at` | `timestamptz` | NO | `now()` | — | Profile creation timestamp (UTC). |
| `updated_at` | `timestamptz` | NO | `now()` | Updated by `trg_profiles_set_updated_at` | Last modification timestamp (UTC). |

### 3.2 `public.ingredients`
| Column | Data Type | Nullable | Default | Constraints | Business Purpose |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | `PK` | Unique ingredient identifier. |
| `code` | `text` | NO | — | `UNIQUE`, `CHECK (code ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$')` | Unique normalized ingredient code (e.g., `ING-FLOUR-001`). |
| `name` | `text` | NO | — | `CHECK (char_length(btrim(name)) BETWEEN 1 AND 120)` | Human-readable ingredient name. |
| `base_unit` | `public.base_unit` | NO | — | `ENUM ('g','ml','pcs')`; immutable via `trg_ingredients_guard_base_unit` once stock, recipe, movement, or consumption dependencies exist | Canonical measurement unit for recipes, stock, and unit cost. Safe to correct only while unused. |
| `min_stock_threshold` | `numeric(14,3)` | NO | `0` | `CHECK (min_stock_threshold >= 0)` | Low-stock alert threshold in `base_unit`. |
| `is_active` | `boolean` | NO | `true` | — | Soft-deactivation flag preserving historical references. |
| `created_at` | `timestamptz` | NO | `now()` | — | Creation timestamp. |
| `updated_at` | `timestamptz` | NO | `now()` | Updated by `trg_ingredients_set_updated_at` | Last update timestamp. |

### 3.3 `public.products`
| Column | Data Type | Nullable | Default | Constraints | Business Purpose |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | `PK` | Unique finished product identifier. |
| `code` | `text` | NO | — | `UNIQUE`, `CHECK (code ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$')` | Unique normalized product code (e.g., `PRD-CHOC-BREAD`). |
| `name` | `text` | NO | — | `CHECK (char_length(btrim(name)) BETWEEN 1 AND 120)` | Product display name. |
| `description` | `text` | YES | `NULL` | `CHECK (description IS NULL OR char_length(btrim(description)) <= 500)` | Optional product description. |
| `selling_price` | `numeric(16,2)` | NO | — | `CHECK (selling_price > 0)` | Current unit selling price in IDR. |
| `min_stock_threshold` | `integer` | NO | `0` | `CHECK (min_stock_threshold >= 0)` | Minimum finished-product integer stock alert threshold. |
| `is_active` | `boolean` | NO | `true` | — | Soft-deactivation flag; cashiers see active products only. |
| `created_at` | `timestamptz` | NO | `now()` | — | Creation timestamp. |
| `updated_at` | `timestamptz` | NO | `now()` | Updated by `trg_products_set_updated_at` | Last update timestamp. |

### 3.4 `public.recipe_items`
| Column | Data Type | Nullable | Default | Constraints | Business Purpose |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | `PK` | Unique recipe line identifier. |
| `product_id` | `uuid` | NO | — | `FK -> products(id) ON DELETE RESTRICT`, `UNIQUE (product_id, ingredient_id)` | Finished bakery product produced by this recipe. |
| `ingredient_id` | `uuid` | NO | — | `FK -> ingredients(id) ON DELETE RESTRICT`, `UNIQUE (product_id, ingredient_id)` | Raw ingredient required by the product recipe. |
| `quantity_required` | `numeric(14,3)` | NO | — | `CHECK (quantity_required > 0)` | Required ingredient quantity (in `base_unit`) per 1 finished product unit. |
| `created_at` | `timestamptz` | NO | `now()` | — | Creation timestamp. |
| `updated_at` | `timestamptz` | NO | `now()` | Updated by `trg_recipe_items_set_updated_at` | Last update timestamp. |

### 3.5 `public.ingredient_stock_balances`
| Column | Data Type | Nullable | Default | Constraints | Business Purpose |
|---|---|---|---|---|---|
| `ingredient_id` | `uuid` | NO | — | `PK`, `FK -> ingredients(id) ON DELETE RESTRICT` | 1:1 ingredient reference (auto-initialized on ingredient insert). |
| `quantity_on_hand` | `numeric(14,3)` | NO | `0` | `CHECK (quantity_on_hand >= 0)` | Current raw ingredient stock in `base_unit`. |
| `total_value` | `numeric(16,2)` | NO | `0` | `CHECK (total_value >= 0)`, `CHECK (quantity_on_hand > 0 OR total_value = 0)` | **Restricted financial column:** total IDR inventory valuation. |
| `updated_at` | `timestamptz` | NO | `now()` | Updated by `trg_ingredient_stock_balances_set_updated_at` | Last balance update timestamp. |

### 3.6 `public.product_stock_balances`
| Column | Data Type | Nullable | Default | Constraints | Business Purpose |
|---|---|---|---|---|---|
| `product_id` | `uuid` | NO | — | `PK`, `FK -> products(id) ON DELETE RESTRICT` | 1:1 finished product reference (auto-initialized on product insert). |
| `quantity_on_hand` | `integer` | NO | `0` | `CHECK (quantity_on_hand >= 0)` | Current finished product units available for sale. |
| `total_value` | `numeric(16,2)` | NO | `0` | `CHECK (total_value >= 0)`, `CHECK (quantity_on_hand > 0 OR total_value = 0)` | **Restricted financial column:** total IDR finished-product cost valuation. |
| `updated_at` | `timestamptz` | NO | `now()` | Updated by `trg_product_stock_balances_set_updated_at` | Last balance update timestamp. |

### 3.7 `public.ingredient_movements` (Append-Only Ledger)
| Column | Data Type | Nullable | Default | Constraints | Business Purpose |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | `PK` | Unique movement entry ID. |
| `ingredient_id` | `uuid` | NO | — | `FK -> ingredients(id) ON DELETE RESTRICT` | Ingredient affected by movement. |
| `movement_type` | `public.ingredient_movement_type` | NO | — | Direction `CHECK` with `quantity_change` and `value_change` | Movement category (`stock_in`, `production_consumption`, `adjustment_in`, `adjustment_out`). |
| `quantity_change` | `numeric(14,3)` | NO | — | `CHECK (quantity_change <> 0)`, signed per `movement_type` | Signed quantity delta (`>0` for in, `<0` for out). |
| `unit_cost_snapshot` | `numeric(16,4)` | NO | — | `CHECK (unit_cost_snapshot >= 0)` | **Restricted financial column:** IDR unit cost applied to this movement. |
| `value_change` | `numeric(16,2)` | NO | — | Signed per `movement_type` | **Restricted financial column:** signed IDR valuation delta. |
| `quantity_before` | `numeric(14,3)` | NO | — | `CHECK (>= 0)`, zero-stock invariant with `value_before` | Ingredient stock quantity prior to movement. |
| `quantity_after` | `numeric(14,3)` | NO | — | `CHECK (quantity_after = quantity_before + quantity_change)`, `>= 0` | Ingredient stock quantity after movement. |
| `value_before` | `numeric(16,2)` | NO | — | `CHECK (>= 0)` | **Restricted financial column:** IDR valuation prior to movement. |
| `value_after` | `numeric(16,2)` | NO | — | `CHECK (value_after = value_before + value_change)`, `>= 0`, zero-stock invariant | **Restricted financial column:** IDR valuation after movement. |
| `reference_type` | `text` | YES | `NULL` | NULL-safe `chk_ing_mov_reference_matrix`: `production_consumption` requires `'production_batch'`; `stock_in` allows `'stock_intake'` or `NULL`; adjustments allow `'manual_adjustment'` or `NULL` | Source transaction domain type. |
| `reference_id` | `uuid` | YES | `NULL` | Required (`IS NOT NULL`) for `production_consumption`; forbidden when `reference_type IS NULL`; optional for `stock_intake` / `manual_adjustment` | Polymorphic source transaction UUID (e.g., `production_batches.id`). Cross-table target existence enforced by Phase 3 atomic RPCs. |
| `performed_by` | `uuid` | NO | — | `FK -> profiles(id) ON DELETE RESTRICT` | Staff member who triggered the movement. |
| `notes` | `text` | YES | `NULL` | `CHECK (char_length(btrim(notes)) <= 500)` | Optional audit/adjustment notes. |
| `moved_at` | `timestamptz` | NO | `now()` | — | Movement event timestamp. |

### 3.8 `public.product_movements` (Append-Only Ledger)
| Column | Data Type | Nullable | Default | Constraints | Business Purpose |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | `PK` | Unique movement entry ID. |
| `product_id` | `uuid` | NO | — | `FK -> products(id) ON DELETE RESTRICT` | Finished product affected by movement. |
| `movement_type` | `public.product_movement_type` | NO | — | Direction `CHECK` with `quantity_change` and `value_change` | Movement category (`production_output`, `sale_deduction`, `adjustment_in`, `adjustment_out`). |
| `quantity_change` | `integer` | NO | — | `CHECK (quantity_change <> 0)`, signed per `movement_type` | Signed integer unit delta (`>0` for in, `<0` for out). |
| `unit_cost_snapshot` | `numeric(16,4)` | NO | — | `CHECK (unit_cost_snapshot >= 0)` | **Restricted financial column:** IDR finished-product unit cost snapshot. |
| `value_change` | `numeric(16,2)` | NO | — | Signed per `movement_type` | **Restricted financial column:** signed IDR valuation delta. |
| `quantity_before` | `integer` | NO | — | `CHECK (>= 0)`, zero-stock invariant with `value_before` | Finished stock quantity before movement. |
| `quantity_after` | `integer` | NO | — | `CHECK (quantity_after = quantity_before + quantity_change)`, `>= 0` | Finished stock quantity after movement. |
| `value_before` | `numeric(16,2)` | NO | — | `CHECK (>= 0)` | **Restricted financial column:** IDR valuation before movement. |
| `value_after` | `numeric(16,2)` | NO | — | `CHECK (value_after = value_before + value_change)`, `>= 0`, zero-stock invariant | **Restricted financial column:** IDR valuation after movement. |
| `reference_type` | `text` | YES | `NULL` | NULL-safe `chk_prod_mov_reference_matrix`: `production_output` requires `'production_batch'`; `sale_deduction` requires `'sale'`; adjustments allow `'manual_adjustment'` or `NULL` | Source transaction domain type. |
| `reference_id` | `uuid` | YES | `NULL` | Required (`IS NOT NULL`) for `production_output` and `sale_deduction`; forbidden when `reference_type IS NULL`; optional for `manual_adjustment` | Polymorphic source transaction UUID. Cross-table target existence enforced by Phase 3 atomic RPCs. |
| `performed_by` | `uuid` | NO | — | `FK -> profiles(id) ON DELETE RESTRICT` | Staff member who triggered the movement. |
| `notes` | `text` | YES | `NULL` | `CHECK (char_length(btrim(notes)) <= 500)` | Optional audit notes. |
| `moved_at` | `timestamptz` | NO | `now()` | — | Movement event timestamp. |

### 3.9 `public.production_batches`
| Column | Data Type | Nullable | Default | Constraints | Business Purpose |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | `PK` | Unique production batch identifier. |
| `reference_code` | `text` | NO | — | `UNIQUE`, `CHECK (reference_code ~ '^[A-Z0-9][A-Z0-9_-]{2,47}$')` | Human-readable batch reference (e.g., `PRD-20261125-0001`). |
| `product_id` | `uuid` | NO | — | `FK -> products(id) ON DELETE RESTRICT` | Finished product produced in this batch. |
| `quantity_produced` | `integer` | NO | — | `CHECK (quantity_produced > 0)` | Integer count of finished units produced. |
| `total_ingredient_cost` | `numeric(16,2)` | NO | — | `CHECK (total_ingredient_cost >= 0)` | **Restricted financial column:** total IDR cost of consumed ingredients. |
| `unit_cost_snapshot` | `numeric(16,4)` | NO | — | `CHECK (unit_cost_snapshot >= 0)` | **Restricted financial column:** historical IDR cost per produced unit. |
| `produced_by` | `uuid` | NO | — | `FK -> profiles(id) ON DELETE RESTRICT` | Responsible production staff member or owner. |
| `notes` | `text` | YES | `NULL` | `CHECK (char_length(btrim(notes)) <= 500)` | Optional batch notes. |
| `idempotency_key` | `text` | NO | — | `UNIQUE`, `CHECK (char_length(btrim(idempotency_key)) BETWEEN 8 AND 128)` | Deduplication key preventing double-recorded batches. |
| `produced_at` | `timestamptz` | NO | `now()` | — | Production completion timestamp. |

### 3.10 `public.production_consumptions`
| Column | Data Type | Nullable | Default | Constraints | Business Purpose |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | `PK` | Unique consumption line identifier. |
| `production_batch_id` | `uuid` | NO | — | `FK -> production_batches(id) ON DELETE RESTRICT`, `UNIQUE (production_batch_id, ingredient_id)` | Parent production batch. |
| `ingredient_id` | `uuid` | NO | — | `FK -> ingredients(id) ON DELETE RESTRICT`, `UNIQUE (production_batch_id, ingredient_id)` | Raw ingredient consumed by batch. |
| `consumed_quantity` | `numeric(14,3)` | NO | — | `CHECK (consumed_quantity > 0)` | Exact raw ingredient quantity deducted (in `base_unit`). |
| `unit_cost_snapshot` | `numeric(16,4)` | NO | — | `CHECK (unit_cost_snapshot >= 0)` | **Restricted financial column:** historical ingredient weighted-average unit cost (IDR). |
| `total_cost` | `numeric(16,2)` | NO | — | `CHECK (total_cost >= 0)` | **Restricted financial column:** historical total IDR cost for this consumed ingredient. |
| `created_at` | `timestamptz` | NO | `now()` | — | Record creation timestamp. |

### 3.11 `public.sales`
| Column | Data Type | Nullable | Default | Constraints | Business Purpose |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | `PK` | Unique sales transaction identifier. |
| `reference_code` | `text` | NO | — | `UNIQUE`, `CHECK (reference_code ~ '^[A-Z0-9][A-Z0-9_-]{2,47}$')` | Human-readable receipt/sale code (e.g., `SAL-20261125-0001`). |
| `sold_by` | `uuid` | NO | — | `FK -> profiles(id) ON DELETE RESTRICT` | Responsible cashier or owner. |
| `total_revenue` | `numeric(16,2)` | NO | — | `CHECK (total_revenue >= 0)` | Total IDR sales revenue across all line items. |
| `total_cogs` | `numeric(16,2)` | NO | — | `CHECK (total_cogs >= 0)` | **Restricted financial column:** total historical IDR cost of goods sold. |
| `notes` | `text` | YES | `NULL` | `CHECK (char_length(btrim(notes)) <= 500)` | Optional sale notes. |
| `idempotency_key` | `text` | NO | — | `UNIQUE`, `CHECK (char_length(btrim(idempotency_key)) BETWEEN 8 AND 128)` | Deduplication key preventing duplicate POS submissions. |
| `sold_at` | `timestamptz` | NO | `now()` | — | Sale completion timestamp. |

### 3.12 `public.sale_items`
| Column | Data Type | Nullable | Default | Constraints | Business Purpose |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | `PK` | Unique sale line identifier. |
| `sale_id` | `uuid` | NO | — | `FK -> sales(id) ON DELETE RESTRICT`, `UNIQUE (sale_id, product_id)` | Parent sales transaction. |
| `product_id` | `uuid` | NO | — | `FK -> products(id) ON DELETE RESTRICT`, `UNIQUE (sale_id, product_id)` | Finished bakery product sold. |
| `quantity_sold` | `integer` | NO | — | `CHECK (quantity_sold > 0)` | Integer quantity of finished product units sold. |
| `unit_price_snapshot` | `numeric(16,2)` | NO | — | `CHECK (unit_price_snapshot > 0)` | Historical IDR selling price per unit at sale time. |
| `unit_cost_snapshot` | `numeric(16,4)` | NO | — | `CHECK (unit_cost_snapshot >= 0)` | **Restricted financial column:** historical finished-product weighted-average unit cost (IDR). |
| `line_revenue` | `numeric(16,2)` | NO | — | `CHECK (line_revenue = round(quantity_sold * unit_price_snapshot, 2))` | Exact historical IDR line revenue. |
| `line_cogs` | `numeric(16,2)` | NO | — | `CHECK (line_cogs >= 0)` | **Restricted financial column:** historical IDR line COGS (absorbs residual value on full stock depletion). |
| `created_at` | `timestamptz` | NO | `now()` | — | Record creation timestamp. |

---

## 4. Planned Future Atomic Transaction Functions (Phase 3 — Not Implemented in Phase 2A)

The Phase 2A schema intentionally denies direct client writes to balances, movement ledgers, production tables, and sales tables. Phase 3 will introduce controlled `SECURITY DEFINER` PostgreSQL RPC functions (`SET search_path = ''`):

| Planned Function | Authorized Roles | Tables Touched & Concurrency Strategy |
|---|---|---|
| `record_ingredient_stock_intake` / `record_ingredient_adjustment` | `owner` | Verifies active `owner`, locks `ingredient_stock_balances` (`FOR UPDATE`), updates weighted-average valuation, and appends an immutable `ingredient_movements` row. |
| `confirm_production` | `owner`, `production_staff` | Verifies active role, checks `production_batches.idempotency_key`, reads `recipe_items` for target active product, locks all required `ingredient_stock_balances` in deterministic `ingredient_id` order (`FOR UPDATE`) to prevent deadlocks, validates sufficient stock, deducts raw ingredients & appends `ingredient_movements` + `production_consumptions`, locks `product_stock_balances` (`FOR UPDATE`), increments finished product stock & value using weighted-average costing, inserts `production_batches`, and appends `product_movements`. Rolls back atomically on any failure. |
| `complete_sale` | `owner`, `cashier` | Verifies active role, checks `sales.idempotency_key`, locks all requested `product_stock_balances` in deterministic `product_id` order (`FOR UPDATE`), validates active products and sufficient finished stock, computes exact `line_revenue` and weighted-average `line_cogs` (absorbing residual value if balance reaches 0), inserts `sales` and `sale_items`, deducts **finished product stock only**, and appends `product_movements`. Never touches raw ingredients. Rolls back atomically on any failure. |

### Cross-Table Integrity Guarantees Enforced by Future Phase 3 RPCs

Because `ingredient_movements.reference_id` and `product_movements.reference_id` are polymorphic UUID references across multiple source domains (`production_batches`, `sales`, optional intake/adjustment receipts), PostgreSQL single-target foreign keys cannot validate target row existence directly. While Migration 4 guarantees every `movement_type <-> reference_type/reference_id` combination is strictly valid and NULL-safe, Phase 3 atomic RPCs (`confirm_production`, `complete_sale`, stock intake/adjustment) **must** guarantee inside the same transaction that:
1. Every `ingredient_movements` row with `movement_type = 'production_consumption'` references a newly inserted `production_batches.id` and matches `production_consumptions` quantities/costs.
2. Every `product_movements` row with `movement_type = 'production_output'` references the exact `production_batches.id` created in that transaction.
3. Every `product_movements` row with `movement_type = 'sale_deduction'` references the exact `sales.id` created in that transaction and matches `sale_items` quantities/COGS.
4. Running snapshots (`quantity_before/after`, `value_before/after`) match the locked `*_stock_balances` row atomically under `FOR UPDATE`.
