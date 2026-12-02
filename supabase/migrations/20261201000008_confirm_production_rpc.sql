-- =============================================================================
-- StockWise Phase 3F.2 — Migration 8: Atomic Production Recording RPC
-- =============================================================================
-- Adds:
--   `public.confirm_production(p_product_id, p_batch_count, p_idempotency_key, p_notes)`
--
-- Security & Integrity Guarantees:
--   - SECURITY DEFINER with explicit `SET search_path = ''`.
--   - `REVOKE ALL` from PUBLIC and anon; `GRANT EXECUTE` to authenticated and
--     service_role, with strict internal guard:
--     `public.has_active_role(ARRAY['owner', 'production_staff']::public.user_role[])`.
--   - Deterministic row-level locking (`FOR UPDATE`) on `public.products`,
--     `public.ingredient_stock_balances` (`ORDER BY ingredient_id ASC`), and
--     `public.product_stock_balances` to prevent race conditions and deadlocks.
--   - Validates all ingredient availability BEFORE performing any mutations
--     (zero partial deductions on failure).
--   - Exact PostgreSQL `NUMERIC` weighted-average costing with zero-stock-zero-value
--     residual absorption when an ingredient balance reaches 0.000.
--   - Atomically writes `production_batches`, `production_consumptions`,
--     `ingredient_stock_balances`, `ingredient_movements`, `product_stock_balances`,
--     and `product_movements` in a single transaction.
--   - Idempotent via `production_batches.idempotency_key` (`8..128` chars) with
--     conflict detection if reused for a different product or quantity.
--   - Financial data isolation: returns operational columns ONLY (never exposes
--     total_ingredient_cost, unit_cost_snapshot, total_cost, or value_*).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.confirm_production(
  p_product_id uuid,
  p_batch_count integer,
  p_idempotency_key text,
  p_notes text DEFAULT NULL
)
RETURNS TABLE (
  batch_id uuid,
  reference_code text,
  product_id uuid,
  quantity_produced integer,
  produced_by uuid,
  notes text,
  produced_at timestamptz,
  was_duplicate boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_idempotency_key text;
  v_notes_clean text;
  v_product_active boolean;
  v_existing_batch public.production_batches%ROWTYPE;
  v_recipe_count integer;
  v_recipe_active boolean;
  v_min_batch_output integer;
  v_max_batch_output integer;
  v_quantity_produced_big bigint;
  v_quantity_produced integer;
  v_prod_qty_before integer;
  v_prod_val_before numeric(16, 2);
  v_prod_qty_after integer;
  v_prod_val_after numeric(16, 2);
  v_batch_id uuid;
  v_reference_code text;
  v_produced_at timestamptz;
  v_total_ingredient_cost numeric(16, 2) := 0;
  v_unit_cost_snapshot numeric(16, 4);
  v_required_qty numeric(14, 3);
  v_ing_avg_cost numeric(16, 4);
  v_ing_qty_after numeric(14, 3);
  v_ing_val_after numeric(16, 2);
  v_line_cost numeric(16, 2);
  v_rec record;
BEGIN
  -- 1. Strict active-role authorization (Owner or Production Staff only)
  IF NOT public.has_active_role(ARRAY['owner', 'production_staff']::public.user_role[]) THEN
    RAISE EXCEPTION 'Forbidden: active owner or production staff role required to record production.'
      USING ERRCODE = '42501';
  END IF;

  v_actor_id := auth.uid();

  -- 2. Input validation
  IF p_product_id IS NULL THEN
    RAISE EXCEPTION 'Product ID is required.' USING ERRCODE = '22023';
  END IF;

  IF p_batch_count IS NULL OR p_batch_count <= 0 THEN
    RAISE EXCEPTION 'Batch count must be a whole number greater than zero.'
      USING ERRCODE = '22023';
  END IF;

  v_idempotency_key := btrim(COALESCE(p_idempotency_key, ''));
  IF char_length(v_idempotency_key) < 8 OR char_length(v_idempotency_key) > 128 THEN
    RAISE EXCEPTION 'Idempotency key must be between 8 and 128 characters.'
      USING ERRCODE = '22023';
  END IF;

  v_notes_clean := NULLIF(btrim(COALESCE(p_notes, '')), '');
  IF v_notes_clean IS NOT NULL AND char_length(v_notes_clean) > 500 THEN
    RAISE EXCEPTION 'Production notes cannot exceed 500 characters.'
      USING ERRCODE = '22023';
  END IF;

  -- 3. Lock target product row to serialize concurrent submissions
  SELECT p.is_active
  INTO v_product_active
  FROM public.products AS p
  WHERE p.id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected product was not found.' USING ERRCODE = 'P0002';
  END IF;

  -- 4. Idempotency check (after locking product)
  SELECT *
  INTO v_existing_batch
  FROM public.production_batches AS pb
  WHERE pb.idempotency_key = v_idempotency_key;

  IF FOUND THEN
    IF v_existing_batch.product_id <> p_product_id THEN
      RAISE EXCEPTION 'Conflicting idempotency key: already used for a different product.'
        USING ERRCODE = '23505';
    END IF;

    -- Also guard against reusing the same key with a different batch count
    SELECT min(r.batch_output_quantity)
    INTO v_min_batch_output
    FROM public.recipe_items AS r
    WHERE r.product_id = p_product_id;

    IF v_min_batch_output IS NOT NULL
       AND (p_batch_count::bigint * v_min_batch_output::bigint) <> v_existing_batch.quantity_produced::bigint THEN
      RAISE EXCEPTION 'Conflicting idempotency key: already used with a different batch count.'
        USING ERRCODE = '23505';
    END IF;

    RETURN QUERY
    SELECT
      v_existing_batch.id,
      v_existing_batch.reference_code,
      v_existing_batch.product_id,
      v_existing_batch.quantity_produced,
      v_existing_batch.produced_by,
      v_existing_batch.notes,
      v_existing_batch.produced_at,
      true;
    RETURN;
  END IF;

  -- 5. Product & recipe validation
  IF NOT v_product_active THEN
    RAISE EXCEPTION 'Cannot record production for an inactive product.'
      USING ERRCODE = '22023';
  END IF;

  SELECT
    count(*)::integer,
    COALESCE(bool_and(r.is_active), false),
    min(r.batch_output_quantity),
    max(r.batch_output_quantity)
  INTO v_recipe_count, v_recipe_active, v_min_batch_output, v_max_batch_output
  FROM public.recipe_items AS r
  WHERE r.product_id = p_product_id;

  IF v_recipe_count = 0 THEN
    RAISE EXCEPTION 'No recipe is defined for this product.'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_recipe_active THEN
    RAISE EXCEPTION 'Cannot record production using an inactive recipe.'
      USING ERRCODE = '22023';
  END IF;

  IF v_min_batch_output IS NULL
     OR v_min_batch_output <= 0
     OR v_min_batch_output <> v_max_batch_output THEN
    RAISE EXCEPTION 'Recipe batch output configuration is inconsistent or invalid.'
      USING ERRCODE = '22023';
  END IF;

  v_quantity_produced_big := p_batch_count::bigint * v_min_batch_output::bigint;
  IF v_quantity_produced_big <= 0 OR v_quantity_produced_big > 2147483647 THEN
    RAISE EXCEPTION 'Calculated production quantity exceeds allowed integer range.'
      USING ERRCODE = '22023';
  END IF;
  v_quantity_produced := v_quantity_produced_big::integer;

  -- 6. Deterministic locking of all required ingredient stock balances (ingredient_id ASC)
  --    followed by the target product stock balance
  PERFORM ib.ingredient_id
  FROM public.ingredient_stock_balances AS ib
  WHERE ib.ingredient_id IN (
    SELECT r.ingredient_id
    FROM public.recipe_items AS r
    WHERE r.product_id = p_product_id
  )
  ORDER BY ib.ingredient_id ASC
  FOR UPDATE;

  SELECT psb.quantity_on_hand, psb.total_value
  INTO v_prod_qty_before, v_prod_val_before
  FROM public.product_stock_balances AS psb
  WHERE psb.product_id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product stock balance record not found.'
      USING ERRCODE = 'P0002';
  END IF;

  -- 7. Validate ALL recipe ingredients (active + sufficient stock) and pre-compute
  --    total ingredient cost BEFORE performing any mutations
  FOR v_rec IN
    SELECT
      r.ingredient_id,
      r.quantity_required,
      i.code AS ingredient_code,
      i.name AS ingredient_name,
      i.is_active AS ingredient_is_active,
      ib.quantity_on_hand,
      ib.total_value
    FROM public.recipe_items AS r
    JOIN public.ingredients AS i ON i.id = r.ingredient_id
    JOIN public.ingredient_stock_balances AS ib ON ib.ingredient_id = r.ingredient_id
    WHERE r.product_id = p_product_id
    ORDER BY r.ingredient_id ASC
  LOOP
    IF NOT v_rec.ingredient_is_active THEN
      RAISE EXCEPTION 'Cannot record production: ingredient "%" (%) is inactive.',
        v_rec.ingredient_name, v_rec.ingredient_code
        USING ERRCODE = '22023';
    END IF;

    IF (p_batch_count::numeric * v_rec.quantity_required) > 99999999999.999::numeric THEN
      RAISE EXCEPTION 'Calculated ingredient requirement exceeds maximum precision.'
        USING ERRCODE = '22023';
    END IF;

    v_required_qty := (p_batch_count::numeric * v_rec.quantity_required)::numeric(14, 3);

    IF v_rec.quantity_on_hand < v_required_qty THEN
      RAISE EXCEPTION 'Insufficient stock for ingredient "%" (%): required %, available %.',
        v_rec.ingredient_name, v_rec.ingredient_code, v_required_qty, v_rec.quantity_on_hand
        USING ERRCODE = '22023';
    END IF;

    v_ing_avg_cost := CASE
      WHEN v_rec.quantity_on_hand > 0
        THEN round(v_rec.total_value / v_rec.quantity_on_hand, 4)::numeric(16, 4)
      ELSE 0::numeric(16, 4)
    END;

    v_ing_qty_after := (v_rec.quantity_on_hand - v_required_qty)::numeric(14, 3);

    IF v_ing_qty_after = 0 THEN
      v_line_cost := v_rec.total_value;
    ELSE
      v_line_cost := LEAST(
        v_rec.total_value,
        round(v_required_qty * v_ing_avg_cost, 2)::numeric(16, 2)
      );
    END IF;

    v_total_ingredient_cost := (v_total_ingredient_cost + v_line_cost)::numeric(16, 2);
  END LOOP;

  v_unit_cost_snapshot := round(
    v_total_ingredient_cost / v_quantity_produced::numeric,
    4
  )::numeric(16, 4);

  -- 8. Generate server-side reference code and insert production_batches header
  v_batch_id := gen_random_uuid();
  v_reference_code :=
    'PRD-' ||
    to_char(now() AT TIME ZONE 'UTC', 'YYYYMMDD') ||
    '-' ||
    upper(substring(replace(v_batch_id::text, '-', '') FROM 1 FOR 12));

  INSERT INTO public.production_batches (
    id,
    reference_code,
    product_id,
    quantity_produced,
    total_ingredient_cost,
    unit_cost_snapshot,
    produced_by,
    notes,
    idempotency_key
  )
  VALUES (
    v_batch_id,
    v_reference_code,
    p_product_id,
    v_quantity_produced,
    v_total_ingredient_cost,
    v_unit_cost_snapshot,
    v_actor_id,
    v_notes_clean,
    v_idempotency_key
  )
  RETURNING public.production_batches.produced_at
  INTO v_produced_at;

  -- 9. Atomically insert production_consumptions, deduct ingredient_stock_balances,
  --    and append ingredient_movements (deterministic ingredient_id ASC order)
  FOR v_rec IN
    SELECT
      r.ingredient_id,
      r.quantity_required,
      ib.quantity_on_hand,
      ib.total_value
    FROM public.recipe_items AS r
    JOIN public.ingredient_stock_balances AS ib ON ib.ingredient_id = r.ingredient_id
    WHERE r.product_id = p_product_id
    ORDER BY r.ingredient_id ASC
  LOOP
    v_required_qty := (p_batch_count::numeric * v_rec.quantity_required)::numeric(14, 3);
    v_ing_avg_cost := CASE
      WHEN v_rec.quantity_on_hand > 0
        THEN round(v_rec.total_value / v_rec.quantity_on_hand, 4)::numeric(16, 4)
      ELSE 0::numeric(16, 4)
    END;

    v_ing_qty_after := (v_rec.quantity_on_hand - v_required_qty)::numeric(14, 3);

    IF v_ing_qty_after = 0 THEN
      v_line_cost := v_rec.total_value;
      v_ing_val_after := 0::numeric(16, 2);
    ELSE
      v_line_cost := LEAST(
        v_rec.total_value,
        round(v_required_qty * v_ing_avg_cost, 2)::numeric(16, 2)
      );
      v_ing_val_after := (v_rec.total_value - v_line_cost)::numeric(16, 2);
    END IF;

    INSERT INTO public.production_consumptions (
      production_batch_id,
      ingredient_id,
      consumed_quantity,
      unit_cost_snapshot,
      total_cost
    )
    VALUES (
      v_batch_id,
      v_rec.ingredient_id,
      v_required_qty,
      v_ing_avg_cost,
      v_line_cost
    );

    UPDATE public.ingredient_stock_balances AS ib
    SET
      quantity_on_hand = v_ing_qty_after,
      total_value = v_ing_val_after
    WHERE ib.ingredient_id = v_rec.ingredient_id;

    INSERT INTO public.ingredient_movements (
      ingredient_id,
      movement_type,
      quantity_change,
      unit_cost_snapshot,
      value_change,
      quantity_before,
      quantity_after,
      value_before,
      value_after,
      reference_type,
      reference_id,
      performed_by,
      notes
    )
    VALUES (
      v_rec.ingredient_id,
      'production_consumption'::public.ingredient_movement_type,
      -v_required_qty,
      v_ing_avg_cost,
      -v_line_cost,
      v_rec.quantity_on_hand,
      v_ing_qty_after,
      v_rec.total_value,
      v_ing_val_after,
      'production_batch',
      v_batch_id,
      v_actor_id,
      v_notes_clean
    );
  END LOOP;

  -- 10. Increase finished product stock balance and append product_movements
  IF (v_prod_qty_before::bigint + v_quantity_produced::bigint) > 2147483647 THEN
    RAISE EXCEPTION 'Resulting finished product stock exceeds integer range.'
      USING ERRCODE = '22023';
  END IF;

  v_prod_qty_after := v_prod_qty_before + v_quantity_produced;
  v_prod_val_after := (v_prod_val_before + v_total_ingredient_cost)::numeric(16, 2);

  UPDATE public.product_stock_balances AS psb
  SET
    quantity_on_hand = v_prod_qty_after,
    total_value = v_prod_val_after
  WHERE psb.product_id = p_product_id;

  INSERT INTO public.product_movements (
    product_id,
    movement_type,
    quantity_change,
    unit_cost_snapshot,
    value_change,
    quantity_before,
    quantity_after,
    value_before,
    value_after,
    reference_type,
    reference_id,
    performed_by,
    notes
  )
  VALUES (
    p_product_id,
    'production_output'::public.product_movement_type,
    v_quantity_produced,
    v_unit_cost_snapshot,
    v_total_ingredient_cost,
    v_prod_qty_before,
    v_prod_qty_after,
    v_prod_val_before,
    v_prod_val_after,
    'production_batch',
    v_batch_id,
    v_actor_id,
    v_notes_clean
  );

  -- 11. Return operational receipt ONLY (financial columns intentionally excluded)
  RETURN QUERY
  SELECT
    v_batch_id,
    v_reference_code,
    p_product_id,
    v_quantity_produced,
    v_actor_id,
    v_notes_clean,
    v_produced_at,
    false;
END;
$$;

COMMENT ON FUNCTION public.confirm_production(uuid, integer, text, text) IS
  'Atomic production RPC for active Owner and Production Staff. Deducts raw ingredients, increments finished product stock, preserves weighted-average costs internally, and returns operational receipt only.';

REVOKE ALL ON FUNCTION public.confirm_production(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_production(uuid, integer, text, text) TO authenticated, service_role;
