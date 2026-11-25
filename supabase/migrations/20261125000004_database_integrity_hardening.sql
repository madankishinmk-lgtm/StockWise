-- =============================================================================
-- StockWise Phase 2A — Migration 4: Database Integrity & Security Hardening
-- =============================================================================
-- Preserves Migrations 1–3 untouched and layers non-destructive hardening:
--   1. Ingredient canonical `base_unit` protection trigger blocking unit
--      changes once stock, recipe, movement, or production dependencies exist
--      (while allowing safe corrections on unused ingredients).
--   2. Explicit finite numeric CHECK constraints rejecting PostgreSQL special
--      values ('NaN', 'Infinity', '-Infinity') across all 28 NUMERIC columns.
--   3. NULL-safe movement reference matrices on ingredient_movements and
--      product_movements enforcing valid movement_type <-> reference_type/id
--      combinations while keeping stock_intake and manual_adjustment supported.
--   4. Immutability triggers on historical transaction tables
--      (production_batches, production_consumptions, sales, sale_items).
--   5. Least-privilege service_role hardening: revoking TRUNCATE, REFERENCES,
--      and TRIGGER on all 12 tables, revoking UPDATE/DELETE on the 6 immutable
--      ledger/historical tables, and revoking DELETE on profiles, ingredients,
--      products, and stock balances while preserving admin provisioning and
--      future transactional workflows.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Ingredient Canonical base_unit Protection Trigger
-- -----------------------------------------------------------------------------
-- Justification for SECURITY DEFINER:
--   Must reliably inspect ingredient_stock_balances (including total_value,
--   which is column-revoked from `authenticated`), recipe_items,
--   ingredient_movements, and production_consumptions regardless of caller
--   column privileges. Uses SET search_path = '' and fully qualified names.

CREATE OR REPLACE FUNCTION public.guard_ingredient_base_unit_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.base_unit IS DISTINCT FROM OLD.base_unit THEN
    IF EXISTS (
      SELECT 1
      FROM public.ingredient_stock_balances AS b
      WHERE b.ingredient_id = OLD.id
        AND (b.quantity_on_hand > 0 OR b.total_value > 0)
    ) OR EXISTS (
      SELECT 1
      FROM public.recipe_items AS ri
      WHERE ri.ingredient_id = OLD.id
    ) OR EXISTS (
      SELECT 1
      FROM public.ingredient_movements AS im
      WHERE im.ingredient_id = OLD.id
    ) OR EXISTS (
      SELECT 1
      FROM public.production_consumptions AS pc
      WHERE pc.ingredient_id = OLD.id
    ) THEN
      RAISE EXCEPTION
        'Cannot change base_unit for ingredient % once stock balance, recipe, movement, or production consumption dependencies exist.',
        OLD.id
        USING ERRCODE = '23000';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_ingredient_base_unit_change() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.guard_ingredient_base_unit_change() IS 'Prevents changing ingredients.base_unit after operational dependencies (stock, recipes, movements, or production consumptions) exist; allows corrections on unused ingredients.';

CREATE TRIGGER trg_ingredients_guard_base_unit
  BEFORE UPDATE ON public.ingredients
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_ingredient_base_unit_change();

-- -----------------------------------------------------------------------------
-- 2. Explicit Finite Numeric Constraints (Reject NaN, Infinity, -Infinity)
-- -----------------------------------------------------------------------------
-- In PostgreSQL 14+, NUMERIC accepts 'NaN', 'Infinity', and '-Infinity', and
-- 'NaN' sorts greater than all finite numbers (so `> 0` and `>= 0` evaluate
-- to TRUE for 'NaN' and 'Infinity'). The constraints below explicitly reject
-- all non-finite numeric values across all 28 NUMERIC columns while preserving
-- existing precision, scale, and valid zero-value rules.

ALTER TABLE public.ingredients
  ADD CONSTRAINT chk_ingredients_min_stock_finite
    CHECK (
      min_stock_threshold <> 'NaN'::numeric
      AND min_stock_threshold <> 'Infinity'::numeric
      AND min_stock_threshold <> '-Infinity'::numeric
    );

ALTER TABLE public.products
  ADD CONSTRAINT chk_products_selling_price_finite
    CHECK (
      selling_price <> 'NaN'::numeric
      AND selling_price <> 'Infinity'::numeric
      AND selling_price <> '-Infinity'::numeric
    );

ALTER TABLE public.recipe_items
  ADD CONSTRAINT chk_recipe_items_quantity_finite
    CHECK (
      quantity_required <> 'NaN'::numeric
      AND quantity_required <> 'Infinity'::numeric
      AND quantity_required <> '-Infinity'::numeric
    );

ALTER TABLE public.ingredient_stock_balances
  ADD CONSTRAINT chk_ingredient_balances_numeric_finite
    CHECK (
      quantity_on_hand <> 'NaN'::numeric
      AND quantity_on_hand <> 'Infinity'::numeric
      AND quantity_on_hand <> '-Infinity'::numeric
      AND total_value <> 'NaN'::numeric
      AND total_value <> 'Infinity'::numeric
      AND total_value <> '-Infinity'::numeric
    );

ALTER TABLE public.product_stock_balances
  ADD CONSTRAINT chk_product_balances_total_value_finite
    CHECK (
      total_value <> 'NaN'::numeric
      AND total_value <> 'Infinity'::numeric
      AND total_value <> '-Infinity'::numeric
    );

ALTER TABLE public.ingredient_movements
  ADD CONSTRAINT chk_ing_mov_numeric_finite
    CHECK (
      quantity_change <> 'NaN'::numeric
      AND quantity_change <> 'Infinity'::numeric
      AND quantity_change <> '-Infinity'::numeric
      AND unit_cost_snapshot <> 'NaN'::numeric
      AND unit_cost_snapshot <> 'Infinity'::numeric
      AND unit_cost_snapshot <> '-Infinity'::numeric
      AND value_change <> 'NaN'::numeric
      AND value_change <> 'Infinity'::numeric
      AND value_change <> '-Infinity'::numeric
      AND quantity_before <> 'NaN'::numeric
      AND quantity_before <> 'Infinity'::numeric
      AND quantity_before <> '-Infinity'::numeric
      AND quantity_after <> 'NaN'::numeric
      AND quantity_after <> 'Infinity'::numeric
      AND quantity_after <> '-Infinity'::numeric
      AND value_before <> 'NaN'::numeric
      AND value_before <> 'Infinity'::numeric
      AND value_before <> '-Infinity'::numeric
      AND value_after <> 'NaN'::numeric
      AND value_after <> 'Infinity'::numeric
      AND value_after <> '-Infinity'::numeric
    );

ALTER TABLE public.product_movements
  ADD CONSTRAINT chk_prod_mov_numeric_finite
    CHECK (
      unit_cost_snapshot <> 'NaN'::numeric
      AND unit_cost_snapshot <> 'Infinity'::numeric
      AND unit_cost_snapshot <> '-Infinity'::numeric
      AND value_change <> 'NaN'::numeric
      AND value_change <> 'Infinity'::numeric
      AND value_change <> '-Infinity'::numeric
      AND value_before <> 'NaN'::numeric
      AND value_before <> 'Infinity'::numeric
      AND value_before <> '-Infinity'::numeric
      AND value_after <> 'NaN'::numeric
      AND value_after <> 'Infinity'::numeric
      AND value_after <> '-Infinity'::numeric
    );

ALTER TABLE public.production_batches
  ADD CONSTRAINT chk_production_batches_numeric_finite
    CHECK (
      total_ingredient_cost <> 'NaN'::numeric
      AND total_ingredient_cost <> 'Infinity'::numeric
      AND total_ingredient_cost <> '-Infinity'::numeric
      AND unit_cost_snapshot <> 'NaN'::numeric
      AND unit_cost_snapshot <> 'Infinity'::numeric
      AND unit_cost_snapshot <> '-Infinity'::numeric
    );

ALTER TABLE public.production_consumptions
  ADD CONSTRAINT chk_production_consumptions_numeric_finite
    CHECK (
      consumed_quantity <> 'NaN'::numeric
      AND consumed_quantity <> 'Infinity'::numeric
      AND consumed_quantity <> '-Infinity'::numeric
      AND unit_cost_snapshot <> 'NaN'::numeric
      AND unit_cost_snapshot <> 'Infinity'::numeric
      AND unit_cost_snapshot <> '-Infinity'::numeric
      AND total_cost <> 'NaN'::numeric
      AND total_cost <> 'Infinity'::numeric
      AND total_cost <> '-Infinity'::numeric
    );

ALTER TABLE public.sales
  ADD CONSTRAINT chk_sales_numeric_finite
    CHECK (
      total_revenue <> 'NaN'::numeric
      AND total_revenue <> 'Infinity'::numeric
      AND total_revenue <> '-Infinity'::numeric
      AND total_cogs <> 'NaN'::numeric
      AND total_cogs <> 'Infinity'::numeric
      AND total_cogs <> '-Infinity'::numeric
    );

ALTER TABLE public.sale_items
  ADD CONSTRAINT chk_sale_items_numeric_finite
    CHECK (
      unit_price_snapshot <> 'NaN'::numeric
      AND unit_price_snapshot <> 'Infinity'::numeric
      AND unit_price_snapshot <> '-Infinity'::numeric
      AND unit_cost_snapshot <> 'NaN'::numeric
      AND unit_cost_snapshot <> 'Infinity'::numeric
      AND unit_cost_snapshot <> '-Infinity'::numeric
      AND line_revenue <> 'NaN'::numeric
      AND line_revenue <> 'Infinity'::numeric
      AND line_revenue <> '-Infinity'::numeric
      AND line_cogs <> 'NaN'::numeric
      AND line_cogs <> 'Infinity'::numeric
      AND line_cogs <> '-Infinity'::numeric
    );

-- -----------------------------------------------------------------------------
-- 3. Strengthen Movement Reference Integrity (NULL-Safe Reference Matrix)
-- -----------------------------------------------------------------------------
-- Replaces narrower reference constraints from Migration 2 with strict,
-- NULL-safe CASE matrices (every branch evaluates strictly to TRUE or FALSE).
-- Polymorphic cross-table reference_id existence (matching production_batches.id
-- or sales.id) is enforced by future Phase 3 atomic RPCs.

ALTER TABLE public.ingredient_movements
  DROP CONSTRAINT IF EXISTS chk_ing_mov_reference_pair,
  DROP CONSTRAINT IF EXISTS chk_ing_mov_production_ref_required,
  ADD CONSTRAINT chk_ing_mov_reference_matrix
    CHECK (
      CASE movement_type
        WHEN 'production_consumption'::public.ingredient_movement_type THEN
          reference_type IS NOT DISTINCT FROM 'production_batch'
          AND reference_id IS NOT NULL
        WHEN 'stock_in'::public.ingredient_movement_type THEN
          (reference_type IS NULL AND reference_id IS NULL)
          OR (reference_type IS NOT DISTINCT FROM 'stock_intake')
        WHEN 'adjustment_in'::public.ingredient_movement_type THEN
          (reference_type IS NULL AND reference_id IS NULL)
          OR (reference_type IS NOT DISTINCT FROM 'manual_adjustment')
        WHEN 'adjustment_out'::public.ingredient_movement_type THEN
          (reference_type IS NULL AND reference_id IS NULL)
          OR (reference_type IS NOT DISTINCT FROM 'manual_adjustment')
      END
    );

ALTER TABLE public.product_movements
  DROP CONSTRAINT IF EXISTS chk_prod_mov_reference_pair,
  DROP CONSTRAINT IF EXISTS chk_prod_mov_production_ref_required,
  DROP CONSTRAINT IF EXISTS chk_prod_mov_sale_ref_required,
  ADD CONSTRAINT chk_prod_mov_reference_matrix
    CHECK (
      CASE movement_type
        WHEN 'production_output'::public.product_movement_type THEN
          reference_type IS NOT DISTINCT FROM 'production_batch'
          AND reference_id IS NOT NULL
        WHEN 'sale_deduction'::public.product_movement_type THEN
          reference_type IS NOT DISTINCT FROM 'sale'
          AND reference_id IS NOT NULL
        WHEN 'adjustment_in'::public.product_movement_type THEN
          (reference_type IS NULL AND reference_id IS NULL)
          OR (reference_type IS NOT DISTINCT FROM 'manual_adjustment')
        WHEN 'adjustment_out'::public.product_movement_type THEN
          (reference_type IS NULL AND reference_id IS NULL)
          OR (reference_type IS NOT DISTINCT FROM 'manual_adjustment')
      END
    );

-- -----------------------------------------------------------------------------
-- 4. Immutability Triggers on Historical Production & Sales Records
-- -----------------------------------------------------------------------------
-- Complements existing append-only triggers on ingredient_movements and
-- product_movements so completed production and sales records cannot be
-- updated or deleted via application or service_role paths.

CREATE OR REPLACE FUNCTION public.prevent_historical_record_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Historical transaction table %.% is immutable; % operations are prohibited.',
    TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_historical_record_mutation() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.prevent_historical_record_mutation() IS 'Blocks UPDATE and DELETE on immutable historical production and sales transaction tables.';

CREATE TRIGGER trg_production_batches_immutable
  BEFORE UPDATE OR DELETE ON public.production_batches
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_historical_record_mutation();

CREATE TRIGGER trg_production_consumptions_immutable
  BEFORE UPDATE OR DELETE ON public.production_consumptions
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_historical_record_mutation();

CREATE TRIGGER trg_sales_immutable
  BEFORE UPDATE OR DELETE ON public.sales
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_historical_record_mutation();

CREATE TRIGGER trg_sale_items_immutable
  BEFORE UPDATE OR DELETE ON public.sale_items
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_historical_record_mutation();

-- -----------------------------------------------------------------------------
-- 5. Least-Privilege Hardening for `service_role`
-- -----------------------------------------------------------------------------
-- Removes unnecessary TRUNCATE, REFERENCES, and TRIGGER privileges from
-- service_role across all 12 tables, and restricts destructive UPDATE/DELETE
-- on immutable historical/ledger tables and soft-deactivated master tables.
-- Legitimate administrative provisioning (profiles INSERT/UPDATE, master data
-- management, balance updates, and future atomic RPC inserts) remains intact.
-- Privileged DBA maintenance continues to use the database owner (`postgres`).

REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE
  public.profiles,
  public.ingredients,
  public.products,
  public.recipe_items,
  public.ingredient_stock_balances,
  public.product_stock_balances,
  public.ingredient_movements,
  public.product_movements,
  public.production_batches,
  public.production_consumptions,
  public.sales,
  public.sale_items
FROM service_role;

REVOKE UPDATE, DELETE ON TABLE
  public.ingredient_movements,
  public.product_movements,
  public.production_batches,
  public.production_consumptions,
  public.sales,
  public.sale_items
FROM service_role;

REVOKE DELETE ON TABLE
  public.profiles,
  public.ingredients,
  public.products,
  public.ingredient_stock_balances,
  public.product_stock_balances
FROM service_role;
