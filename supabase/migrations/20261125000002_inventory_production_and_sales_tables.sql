-- =============================================================================
-- StockWise Phase 2A — Migration 2: Inventory, Production, and Sales Tables
-- =============================================================================
-- Tables created (8 of 12; cumulative total = 12 application tables):
--   5.  public.ingredient_stock_balances
--   6.  public.product_stock_balances
--   7.  public.ingredient_movements
--   8.  public.product_movements
--   9.  public.production_batches
--   10. public.production_consumptions
--   11. public.sales
--   12. public.sale_items
--
-- Integrity Guarantees:
--   - Separate raw ingredient and finished product balance/movement domains.
--   - Zero negative stock and zero negative inventory values.
--   - Zero-stock invariant: quantity_on_hand = 0 => total_value = 0.00.
--   - Append-only movement ledgers enforced via BEFORE UPDATE/DELETE trigger.
--   - Historical transaction records protected via ON DELETE RESTRICT.
--   - Exact IDR financial precision: numeric(16,2) totals/prices,
--     numeric(16,4) weighted-average unit cost snapshots.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Table 5: public.ingredient_stock_balances
-- -----------------------------------------------------------------------------

CREATE TABLE public.ingredient_stock_balances (
  ingredient_id uuid PRIMARY KEY REFERENCES public.ingredients(id) ON DELETE RESTRICT,
  quantity_on_hand numeric(14, 3) NOT NULL DEFAULT 0,
  total_value numeric(16, 2) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT chk_ingredient_balances_qty_non_negative
    CHECK (quantity_on_hand >= 0),
  CONSTRAINT chk_ingredient_balances_value_non_negative
    CHECK (total_value >= 0),
  CONSTRAINT chk_ingredient_balances_zero_stock_zero_value
    CHECK (quantity_on_hand > 0 OR total_value = 0)
);

COMMENT ON TABLE public.ingredient_stock_balances IS 'Current 1:1 raw ingredient stock quantity and weighted-average total inventory value (IDR).';
COMMENT ON COLUMN public.ingredient_stock_balances.quantity_on_hand IS 'Current raw ingredient quantity on hand in base_unit (numeric(14,3), >= 0).';
COMMENT ON COLUMN public.ingredient_stock_balances.total_value IS 'SENSITIVE FINANCIAL COLUMN: Total inventory valuation in IDR (numeric(16,2), >= 0). Must equal 0 when quantity_on_hand = 0.';

CREATE TRIGGER trg_ingredient_stock_balances_set_updated_at
  BEFORE UPDATE ON public.ingredient_stock_balances
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. Table 6: public.product_stock_balances
-- -----------------------------------------------------------------------------

CREATE TABLE public.product_stock_balances (
  product_id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity_on_hand integer NOT NULL DEFAULT 0,
  total_value numeric(16, 2) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT chk_product_balances_qty_non_negative
    CHECK (quantity_on_hand >= 0),
  CONSTRAINT chk_product_balances_value_non_negative
    CHECK (total_value >= 0),
  CONSTRAINT chk_product_balances_zero_stock_zero_value
    CHECK (quantity_on_hand > 0 OR total_value = 0)
);

COMMENT ON TABLE public.product_stock_balances IS 'Current 1:1 finished bakery product integer stock quantity and weighted-average total inventory value (IDR).';
COMMENT ON COLUMN public.product_stock_balances.quantity_on_hand IS 'Current finished product units available for sale (integer, >= 0).';
COMMENT ON COLUMN public.product_stock_balances.total_value IS 'SENSITIVE FINANCIAL COLUMN: Total finished-product inventory cost valuation in IDR (numeric(16,2), >= 0). Must equal 0 when quantity_on_hand = 0.';

CREATE TRIGGER trg_product_stock_balances_set_updated_at
  BEFORE UPDATE ON public.product_stock_balances
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Automatic Zero-Balance Initialization Triggers
-- -----------------------------------------------------------------------------
-- Ensures every newly created ingredient or product starts with an exact
-- zero balance row without requiring client-side INSERT grants on balance tables.

CREATE OR REPLACE FUNCTION public.init_ingredient_stock_balance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.ingredient_stock_balances (ingredient_id, quantity_on_hand, total_value)
  VALUES (NEW.id, 0, 0)
  ON CONFLICT (ingredient_id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.init_ingredient_stock_balance() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.init_ingredient_stock_balance() IS 'Automatically initializes a 0-quantity, 0-value row in ingredient_stock_balances when an ingredient is created.';

CREATE TRIGGER trg_ingredients_init_balance
  AFTER INSERT ON public.ingredients
  FOR EACH ROW
  EXECUTE FUNCTION public.init_ingredient_stock_balance();

CREATE OR REPLACE FUNCTION public.init_product_stock_balance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.product_stock_balances (product_id, quantity_on_hand, total_value)
  VALUES (NEW.id, 0, 0)
  ON CONFLICT (product_id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.init_product_stock_balance() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.init_product_stock_balance() IS 'Automatically initializes a 0-quantity, 0-value row in product_stock_balances when a product is created.';

CREATE TRIGGER trg_products_init_balance
  AFTER INSERT ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.init_product_stock_balance();

-- -----------------------------------------------------------------------------
-- 4. Append-Only Ledger Immutability Trigger Function
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prevent_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Movement ledger table %.% is append-only; % operations are prohibited.',
    TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_ledger_mutation() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.prevent_ledger_mutation() IS 'Blocks UPDATE and DELETE operations on append-only inventory movement ledger tables.';

-- -----------------------------------------------------------------------------
-- 5. Table 7: public.ingredient_movements
-- -----------------------------------------------------------------------------

CREATE TABLE public.ingredient_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE RESTRICT,
  movement_type public.ingredient_movement_type NOT NULL,
  quantity_change numeric(14, 3) NOT NULL,
  unit_cost_snapshot numeric(16, 4) NOT NULL,
  value_change numeric(16, 2) NOT NULL,
  quantity_before numeric(14, 3) NOT NULL,
  quantity_after numeric(14, 3) NOT NULL,
  value_before numeric(16, 2) NOT NULL,
  value_after numeric(16, 2) NOT NULL,
  reference_type text NULL,
  reference_id uuid NULL,
  performed_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  notes text NULL,
  moved_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT chk_ing_mov_qty_non_zero
    CHECK (quantity_change <> 0),
  CONSTRAINT chk_ing_mov_unit_cost_non_negative
    CHECK (unit_cost_snapshot >= 0),
  CONSTRAINT chk_ing_mov_direction
    CHECK (
      (movement_type IN ('stock_in', 'adjustment_in') AND quantity_change > 0 AND value_change >= 0)
      OR
      (movement_type IN ('production_consumption', 'adjustment_out') AND quantity_change < 0 AND value_change <= 0)
    ),
  CONSTRAINT chk_ing_mov_snapshots_non_negative
    CHECK (
      quantity_before >= 0
      AND quantity_after >= 0
      AND value_before >= 0
      AND value_after >= 0
    ),
  CONSTRAINT chk_ing_mov_running_qty
    CHECK (quantity_after = quantity_before + quantity_change),
  CONSTRAINT chk_ing_mov_running_value
    CHECK (value_after = value_before + value_change),
  CONSTRAINT chk_ing_mov_zero_stock_before
    CHECK (quantity_before > 0 OR value_before = 0),
  CONSTRAINT chk_ing_mov_zero_stock_after
    CHECK (quantity_after > 0 OR value_after = 0),
  CONSTRAINT chk_ing_mov_reference_type
    CHECK (
      reference_type IS NULL
      OR reference_type IN ('production_batch', 'stock_intake', 'manual_adjustment')
    ),
  CONSTRAINT chk_ing_mov_reference_pair
    CHECK (reference_id IS NULL OR reference_type IS NOT NULL),
  CONSTRAINT chk_ing_mov_production_ref_required
    CHECK (
      movement_type <> 'production_consumption'
      OR (reference_type = 'production_batch' AND reference_id IS NOT NULL)
    ),
  CONSTRAINT chk_ing_mov_notes_length
    CHECK (notes IS NULL OR char_length(btrim(notes)) <= 500)
);

COMMENT ON TABLE public.ingredient_movements IS 'Append-only audit ledger of all raw ingredient stock quantity and valuation changes.';
COMMENT ON COLUMN public.ingredient_movements.unit_cost_snapshot IS 'SENSITIVE FINANCIAL COLUMN: Unit cost in IDR per base_unit applied to this movement (numeric(16,4)).';
COMMENT ON COLUMN public.ingredient_movements.value_change IS 'SENSITIVE FINANCIAL COLUMN: Signed IDR inventory value delta (numeric(16,2)).';
COMMENT ON COLUMN public.ingredient_movements.value_before IS 'SENSITIVE FINANCIAL COLUMN: Ingredient total inventory value in IDR before this movement.';
COMMENT ON COLUMN public.ingredient_movements.value_after IS 'SENSITIVE FINANCIAL COLUMN: Ingredient total inventory value in IDR after this movement.';

CREATE INDEX idx_ingredient_movements_ingredient_moved_at
  ON public.ingredient_movements (ingredient_id, moved_at DESC);
CREATE INDEX idx_ingredient_movements_reference
  ON public.ingredient_movements (reference_type, reference_id)
  WHERE reference_id IS NOT NULL;
CREATE INDEX idx_ingredient_movements_performed_by
  ON public.ingredient_movements (performed_by);

CREATE TRIGGER trg_ingredient_movements_immutable
  BEFORE UPDATE OR DELETE ON public.ingredient_movements
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_ledger_mutation();

-- -----------------------------------------------------------------------------
-- 6. Table 8: public.product_movements
-- -----------------------------------------------------------------------------

CREATE TABLE public.product_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  movement_type public.product_movement_type NOT NULL,
  quantity_change integer NOT NULL,
  unit_cost_snapshot numeric(16, 4) NOT NULL,
  value_change numeric(16, 2) NOT NULL,
  quantity_before integer NOT NULL,
  quantity_after integer NOT NULL,
  value_before numeric(16, 2) NOT NULL,
  value_after numeric(16, 2) NOT NULL,
  reference_type text NULL,
  reference_id uuid NULL,
  performed_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  notes text NULL,
  moved_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT chk_prod_mov_qty_non_zero
    CHECK (quantity_change <> 0),
  CONSTRAINT chk_prod_mov_unit_cost_non_negative
    CHECK (unit_cost_snapshot >= 0),
  CONSTRAINT chk_prod_mov_direction
    CHECK (
      (movement_type IN ('production_output', 'adjustment_in') AND quantity_change > 0 AND value_change >= 0)
      OR
      (movement_type IN ('sale_deduction', 'adjustment_out') AND quantity_change < 0 AND value_change <= 0)
    ),
  CONSTRAINT chk_prod_mov_snapshots_non_negative
    CHECK (
      quantity_before >= 0
      AND quantity_after >= 0
      AND value_before >= 0
      AND value_after >= 0
    ),
  CONSTRAINT chk_prod_mov_running_qty
    CHECK (quantity_after = quantity_before + quantity_change),
  CONSTRAINT chk_prod_mov_running_value
    CHECK (value_after = value_before + value_change),
  CONSTRAINT chk_prod_mov_zero_stock_before
    CHECK (quantity_before > 0 OR value_before = 0),
  CONSTRAINT chk_prod_mov_zero_stock_after
    CHECK (quantity_after > 0 OR value_after = 0),
  CONSTRAINT chk_prod_mov_reference_type
    CHECK (
      reference_type IS NULL
      OR reference_type IN ('production_batch', 'sale', 'manual_adjustment')
    ),
  CONSTRAINT chk_prod_mov_reference_pair
    CHECK (reference_id IS NULL OR reference_type IS NOT NULL),
  CONSTRAINT chk_prod_mov_production_ref_required
    CHECK (
      movement_type <> 'production_output'
      OR (reference_type = 'production_batch' AND reference_id IS NOT NULL)
    ),
  CONSTRAINT chk_prod_mov_sale_ref_required
    CHECK (
      movement_type <> 'sale_deduction'
      OR (reference_type = 'sale' AND reference_id IS NOT NULL)
    ),
  CONSTRAINT chk_prod_mov_notes_length
    CHECK (notes IS NULL OR char_length(btrim(notes)) <= 500)
);

COMMENT ON TABLE public.product_movements IS 'Append-only audit ledger of all finished bakery product stock quantity and cost valuation changes.';
COMMENT ON COLUMN public.product_movements.unit_cost_snapshot IS 'SENSITIVE FINANCIAL COLUMN: Finished product weighted-average unit cost in IDR applied to this movement (numeric(16,4)).';
COMMENT ON COLUMN public.product_movements.value_change IS 'SENSITIVE FINANCIAL COLUMN: Signed IDR finished-product inventory value delta (numeric(16,2)).';
COMMENT ON COLUMN public.product_movements.value_before IS 'SENSITIVE FINANCIAL COLUMN: Product total inventory value in IDR before this movement.';
COMMENT ON COLUMN public.product_movements.value_after IS 'SENSITIVE FINANCIAL COLUMN: Product total inventory value in IDR after this movement.';

CREATE INDEX idx_product_movements_product_moved_at
  ON public.product_movements (product_id, moved_at DESC);
CREATE INDEX idx_product_movements_reference
  ON public.product_movements (reference_type, reference_id)
  WHERE reference_id IS NOT NULL;
CREATE INDEX idx_product_movements_performed_by
  ON public.product_movements (performed_by);

CREATE TRIGGER trg_product_movements_immutable
  BEFORE UPDATE OR DELETE ON public.product_movements
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_ledger_mutation();

-- -----------------------------------------------------------------------------
-- 7. Table 9: public.production_batches
-- -----------------------------------------------------------------------------

CREATE TABLE public.production_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code text NOT NULL,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity_produced integer NOT NULL,
  total_ingredient_cost numeric(16, 2) NOT NULL,
  unit_cost_snapshot numeric(16, 4) NOT NULL,
  produced_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  notes text NULL,
  idempotency_key text NOT NULL,
  produced_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT uq_production_batches_reference_code UNIQUE (reference_code),
  CONSTRAINT uq_production_batches_idempotency_key UNIQUE (idempotency_key),
  CONSTRAINT chk_production_batches_ref_format
    CHECK (reference_code ~ '^[A-Z0-9][A-Z0-9_-]{2,47}$'),
  CONSTRAINT chk_production_batches_qty_positive
    CHECK (quantity_produced > 0),
  CONSTRAINT chk_production_batches_total_cost_non_negative
    CHECK (total_ingredient_cost >= 0),
  CONSTRAINT chk_production_batches_unit_cost_non_negative
    CHECK (unit_cost_snapshot >= 0),
  CONSTRAINT chk_production_batches_idempotency_length
    CHECK (char_length(btrim(idempotency_key)) BETWEEN 8 AND 128),
  CONSTRAINT chk_production_batches_notes_length
    CHECK (notes IS NULL OR char_length(btrim(notes)) <= 500)
);

COMMENT ON TABLE public.production_batches IS 'Immutable header records of completed bakery production batches.';
COMMENT ON COLUMN public.production_batches.total_ingredient_cost IS 'SENSITIVE FINANCIAL COLUMN: Total historical cost (IDR) of raw ingredients consumed by this batch.';
COMMENT ON COLUMN public.production_batches.unit_cost_snapshot IS 'SENSITIVE FINANCIAL COLUMN: Historical unit production cost snapshot (IDR, numeric(16,4)) added to finished product stock.';
COMMENT ON COLUMN public.production_batches.idempotency_key IS 'Client/server deduplication token preventing duplicate production submissions.';

CREATE INDEX idx_production_batches_product_produced_at
  ON public.production_batches (product_id, produced_at DESC);
CREATE INDEX idx_production_batches_produced_by
  ON public.production_batches (produced_by, produced_at DESC);

-- -----------------------------------------------------------------------------
-- 8. Table 10: public.production_consumptions
-- -----------------------------------------------------------------------------

CREATE TABLE public.production_consumptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  production_batch_id uuid NOT NULL REFERENCES public.production_batches(id) ON DELETE RESTRICT,
  ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE RESTRICT,
  consumed_quantity numeric(14, 3) NOT NULL,
  unit_cost_snapshot numeric(16, 4) NOT NULL,
  total_cost numeric(16, 2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT uq_production_consumptions_batch_ingredient
    UNIQUE (production_batch_id, ingredient_id),
  CONSTRAINT chk_production_consumptions_qty_positive
    CHECK (consumed_quantity > 0),
  CONSTRAINT chk_production_consumptions_unit_cost_non_negative
    CHECK (unit_cost_snapshot >= 0),
  CONSTRAINT chk_production_consumptions_total_cost_non_negative
    CHECK (total_cost >= 0)
);

COMMENT ON TABLE public.production_consumptions IS 'Immutable line-level snapshot of raw ingredients consumed and historical costs incurred for each production batch.';
COMMENT ON COLUMN public.production_consumptions.unit_cost_snapshot IS 'SENSITIVE FINANCIAL COLUMN: Historical weighted-average ingredient unit cost (IDR, numeric(16,4)) at production time.';
COMMENT ON COLUMN public.production_consumptions.total_cost IS 'SENSITIVE FINANCIAL COLUMN: Historical total cost (IDR, numeric(16,2)) for this consumed ingredient line.';

CREATE INDEX idx_production_consumptions_ingredient_id
  ON public.production_consumptions (ingredient_id);

-- -----------------------------------------------------------------------------
-- 9. Table 11: public.sales
-- -----------------------------------------------------------------------------

CREATE TABLE public.sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code text NOT NULL,
  sold_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  total_revenue numeric(16, 2) NOT NULL,
  total_cogs numeric(16, 2) NOT NULL,
  notes text NULL,
  idempotency_key text NOT NULL,
  sold_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT uq_sales_reference_code UNIQUE (reference_code),
  CONSTRAINT uq_sales_idempotency_key UNIQUE (idempotency_key),
  CONSTRAINT chk_sales_ref_format
    CHECK (reference_code ~ '^[A-Z0-9][A-Z0-9_-]{2,47}$'),
  CONSTRAINT chk_sales_total_revenue_non_negative
    CHECK (total_revenue >= 0),
  CONSTRAINT chk_sales_total_cogs_non_negative
    CHECK (total_cogs >= 0),
  CONSTRAINT chk_sales_idempotency_length
    CHECK (char_length(btrim(idempotency_key)) BETWEEN 8 AND 128),
  CONSTRAINT chk_sales_notes_length
    CHECK (notes IS NULL OR char_length(btrim(notes)) <= 500)
);

COMMENT ON TABLE public.sales IS 'Immutable header records of completed POS/sales transactions. Selling deducts finished product stock only.';
COMMENT ON COLUMN public.sales.total_revenue IS 'Total sales revenue in IDR (numeric(16,2)). Estimated gross profit = total_revenue - total_cogs (not net profit).';
COMMENT ON COLUMN public.sales.total_cogs IS 'SENSITIVE FINANCIAL COLUMN: Total historical cost of goods sold in IDR (numeric(16,2)). Restricted to active owners.';
COMMENT ON COLUMN public.sales.idempotency_key IS 'Client/server deduplication token preventing duplicate sale submissions.';

CREATE INDEX idx_sales_sold_by_sold_at
  ON public.sales (sold_by, sold_at DESC);
CREATE INDEX idx_sales_sold_at
  ON public.sales (sold_at DESC);

-- -----------------------------------------------------------------------------
-- 10. Table 12: public.sale_items
-- -----------------------------------------------------------------------------

CREATE TABLE public.sale_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL REFERENCES public.sales(id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity_sold integer NOT NULL,
  unit_price_snapshot numeric(16, 2) NOT NULL,
  unit_cost_snapshot numeric(16, 4) NOT NULL,
  line_revenue numeric(16, 2) NOT NULL,
  line_cogs numeric(16, 2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT uq_sale_items_sale_product UNIQUE (sale_id, product_id),
  CONSTRAINT chk_sale_items_qty_positive
    CHECK (quantity_sold > 0),
  CONSTRAINT chk_sale_items_unit_price_positive
    CHECK (unit_price_snapshot > 0),
  CONSTRAINT chk_sale_items_unit_cost_non_negative
    CHECK (unit_cost_snapshot >= 0),
  CONSTRAINT chk_sale_items_line_revenue_exact
    CHECK (line_revenue = round(quantity_sold * unit_price_snapshot, 2)),
  CONSTRAINT chk_sale_items_line_cogs_non_negative
    CHECK (line_cogs >= 0)
);

COMMENT ON TABLE public.sale_items IS 'Immutable line items for each sale with historical selling price and finished-product COGS snapshots.';
COMMENT ON COLUMN public.sale_items.unit_price_snapshot IS 'Historical product unit selling price (IDR, numeric(16,2)) captured at sale time.';
COMMENT ON COLUMN public.sale_items.unit_cost_snapshot IS 'SENSITIVE FINANCIAL COLUMN: Historical finished-product weighted-average unit cost (IDR, numeric(16,4)) at sale time.';
COMMENT ON COLUMN public.sale_items.line_revenue IS 'Exact historical line revenue in IDR (quantity_sold * unit_price_snapshot).';
COMMENT ON COLUMN public.sale_items.line_cogs IS 'SENSITIVE FINANCIAL COLUMN: Historical line cost of goods sold in IDR (numeric(16,2)). Restricted to active owners.';

CREATE INDEX idx_sale_items_product_id ON public.sale_items (product_id);
