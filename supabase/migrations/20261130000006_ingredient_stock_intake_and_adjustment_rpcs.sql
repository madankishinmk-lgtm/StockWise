-- =============================================================================
-- StockWise Phase 3B — Migration 6: Atomic Stock Intake & Adjustment RPCs
-- =============================================================================
-- Adds:
--   1. Partial unique index on public.ingredient_movements (reference_type, reference_id)
--      for 'stock_intake' and 'manual_adjustment' to guarantee database-level
--      idempotency / duplicate-submission protection.
--   2. public.record_ingredient_stock_intake(...) — Owner-only atomic RPC for
--      raw ingredient stock intake with weighted-average costing in NUMERIC.
--   3. public.record_ingredient_stock_adjustment(...) — Owner-only atomic RPC
--      for raw ingredient stock increase/decrease adjustments with non-negative
--      stock enforcement and zero-stock-zero-value residual absorption.
--
-- Security & Integrity Guarantees:
--   - SECURITY DEFINER with explicit `SET search_path = ''`.
--   - `REVOKE ALL` from PUBLIC and anon; `GRANT EXECUTE` to authenticated and
--     service_role, with strict internal `public.is_active_owner()` guard.
--   - Row-level locking (`FOR UPDATE`) on `public.ingredient_stock_balances`.
--   - Rejects NULL, zero, negative, NaN, Infinity, and inactive/missing
--     ingredients independently of the application UI.
--   - Preserves existing append-only ledger immutability and column-level
--     financial isolation.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Idempotency Index for Stock Intake and Manual Adjustments
-- -----------------------------------------------------------------------------

CREATE UNIQUE INDEX IF NOT EXISTS uq_ingredient_movements_idempotency
  ON public.ingredient_movements (reference_type, reference_id)
  WHERE reference_type IN ('stock_intake', 'manual_adjustment')
    AND reference_id IS NOT NULL;

COMMENT ON INDEX public.uq_ingredient_movements_idempotency IS
  'Prevents duplicate stock_intake or manual_adjustment movements for the same client idempotency UUID.';

-- -----------------------------------------------------------------------------
-- 2. RPC: public.record_ingredient_stock_intake
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.record_ingredient_stock_intake(
  p_ingredient_id uuid,
  p_quantity numeric,
  p_unit_cost numeric,
  p_idempotency_key uuid,
  p_supplier_name text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS TABLE (
  movement_id uuid,
  ingredient_id uuid,
  movement_type public.ingredient_movement_type,
  quantity_change numeric(14, 3),
  unit_cost_snapshot numeric(16, 4),
  value_change numeric(16, 2),
  quantity_before numeric(14, 3),
  quantity_after numeric(14, 3),
  value_before numeric(16, 2),
  value_after numeric(16, 2),
  weighted_avg_unit_cost numeric(16, 4),
  notes text,
  moved_at timestamptz,
  was_duplicate boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_ing_active boolean;
  v_qty numeric(14, 3);
  v_unit_cost numeric(16, 4);
  v_qty_before numeric(14, 3);
  v_value_before numeric(16, 2);
  v_value_change numeric(16, 2);
  v_qty_after numeric(14, 3);
  v_value_after numeric(16, 2);
  v_avg_cost_after numeric(16, 4);
  v_supplier_clean text;
  v_notes_clean text;
  v_combined_notes text;
  v_existing public.ingredient_movements%ROWTYPE;
  v_inserted public.ingredient_movements%ROWTYPE;
BEGIN
  -- 1. Strict active-owner authorization
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to record ingredient stock intake.'
      USING ERRCODE = '42501';
  END IF;

  v_actor_id := auth.uid();

  -- 2. Validate required parameters and finite numeric bounds
  IF p_ingredient_id IS NULL THEN
    RAISE EXCEPTION 'Ingredient ID is required.' USING ERRCODE = '22023';
  END IF;

  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Idempotency key is required.' USING ERRCODE = '22023';
  END IF;

  IF p_quantity IS NULL
     OR p_quantity = 'NaN'::numeric
     OR p_quantity = 'Infinity'::numeric
     OR p_quantity = '-Infinity'::numeric
     OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Intake quantity must be a finite number greater than zero.'
      USING ERRCODE = '22023';
  END IF;

  IF p_quantity <> round(p_quantity, 3) THEN
    RAISE EXCEPTION 'Intake quantity cannot exceed 3 decimal places.'
      USING ERRCODE = '22023';
  END IF;

  IF p_quantity > 99999999999.999::numeric THEN
    RAISE EXCEPTION 'Intake quantity exceeds maximum allowed precision.'
      USING ERRCODE = '22023';
  END IF;

  IF p_unit_cost IS NULL
     OR p_unit_cost = 'NaN'::numeric
     OR p_unit_cost = 'Infinity'::numeric
     OR p_unit_cost = '-Infinity'::numeric
     OR p_unit_cost <= 0 THEN
    RAISE EXCEPTION 'Unit cost must be a finite number greater than zero.'
      USING ERRCODE = '22023';
  END IF;

  IF p_unit_cost <> round(p_unit_cost, 4) THEN
    RAISE EXCEPTION 'Unit cost cannot exceed 4 decimal places.'
      USING ERRCODE = '22023';
  END IF;

  IF p_unit_cost > 999999999999.9999::numeric THEN
    RAISE EXCEPTION 'Unit cost exceeds maximum allowed precision.'
      USING ERRCODE = '22023';
  END IF;

  v_qty := p_quantity::numeric(14, 3);
  v_unit_cost := p_unit_cost::numeric(16, 4);

  v_supplier_clean := NULLIF(btrim(COALESCE(p_supplier_name, '')), '');
  v_notes_clean := NULLIF(btrim(COALESCE(p_notes, '')), '');

  IF v_supplier_clean IS NOT NULL AND char_length(v_supplier_clean) > 120 THEN
    RAISE EXCEPTION 'Supplier name must be 120 characters or fewer.'
      USING ERRCODE = '22023';
  END IF;

  IF v_supplier_clean IS NOT NULL AND v_notes_clean IS NOT NULL THEN
    v_combined_notes := 'Supplier: ' || v_supplier_clean || ' | ' || v_notes_clean;
  ELSIF v_supplier_clean IS NOT NULL THEN
    v_combined_notes := 'Supplier: ' || v_supplier_clean;
  ELSE
    v_combined_notes := v_notes_clean;
  END IF;

  IF v_combined_notes IS NOT NULL AND char_length(v_combined_notes) > 500 THEN
    RAISE EXCEPTION 'Combined supplier and notes cannot exceed 500 characters.'
      USING ERRCODE = '22023';
  END IF;

  -- 3. Verify ingredient exists and is active
  SELECT i.is_active
  INTO v_ing_active
  FROM public.ingredients AS i
  WHERE i.id = p_ingredient_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ingredient not found.' USING ERRCODE = 'P0002';
  END IF;

  -- 4. Lock stock balance row to serialize concurrent mutations
  SELECT b.quantity_on_hand, b.total_value
  INTO v_qty_before, v_value_before
  FROM public.ingredient_stock_balances AS b
  WHERE b.ingredient_id = p_ingredient_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ingredient stock balance record not found.' USING ERRCODE = 'P0002';
  END IF;

  -- 5. Idempotency check (after row lock so concurrent retries serialize cleanly)
  SELECT *
  INTO v_existing
  FROM public.ingredient_movements AS m
  WHERE m.reference_type = 'stock_intake'
    AND m.reference_id = p_idempotency_key;

  IF FOUND THEN
    IF v_existing.ingredient_id <> p_ingredient_id THEN
      RAISE EXCEPTION 'Duplicate idempotency key already used for a different ingredient.'
        USING ERRCODE = '23505';
    END IF;

    RETURN QUERY
    SELECT
      v_existing.id,
      v_existing.ingredient_id,
      v_existing.movement_type,
      v_existing.quantity_change,
      v_existing.unit_cost_snapshot,
      v_existing.value_change,
      v_existing.quantity_before,
      v_existing.quantity_after,
      v_existing.value_before,
      v_existing.value_after,
      CASE
        WHEN v_existing.quantity_after > 0
          THEN round(v_existing.value_after / v_existing.quantity_after, 4)::numeric(16, 4)
        ELSE 0::numeric(16, 4)
      END,
      v_existing.notes,
      v_existing.moved_at,
      true;
    RETURN;
  END IF;

  IF NOT v_ing_active THEN
    RAISE EXCEPTION 'Cannot record stock intake for an inactive ingredient.'
      USING ERRCODE = '22023';
  END IF;

  -- 6. Compute exact weighted-average inventory valuation in PostgreSQL NUMERIC
  v_value_change := round(v_qty * v_unit_cost, 2)::numeric(16, 2);
  v_qty_after := (v_qty_before + v_qty)::numeric(14, 3);
  v_value_after := (v_value_before + v_value_change)::numeric(16, 2);
  v_avg_cost_after := CASE
    WHEN v_qty_after > 0 THEN round(v_value_after / v_qty_after, 4)::numeric(16, 4)
    ELSE 0::numeric(16, 4)
  END;

  -- 7. Atomically update balance and append movement ledger entry
  UPDATE public.ingredient_stock_balances
  SET
    quantity_on_hand = v_qty_after,
    total_value = v_value_after
  WHERE public.ingredient_stock_balances.ingredient_id = p_ingredient_id;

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
    p_ingredient_id,
    'stock_in'::public.ingredient_movement_type,
    v_qty,
    v_unit_cost,
    v_value_change,
    v_qty_before,
    v_qty_after,
    v_value_before,
    v_value_after,
    'stock_intake',
    p_idempotency_key,
    v_actor_id,
    v_combined_notes
  )
  RETURNING *
  INTO v_inserted;

  RETURN QUERY
  SELECT
    v_inserted.id,
    v_inserted.ingredient_id,
    v_inserted.movement_type,
    v_inserted.quantity_change,
    v_inserted.unit_cost_snapshot,
    v_inserted.value_change,
    v_inserted.quantity_before,
    v_inserted.quantity_after,
    v_inserted.value_before,
    v_inserted.value_after,
    v_avg_cost_after,
    v_inserted.notes,
    v_inserted.moved_at,
    false;
END;
$$;

COMMENT ON FUNCTION public.record_ingredient_stock_intake(uuid, numeric, numeric, uuid, text, text) IS
  'Owner-only atomic RPC that records raw ingredient stock intake, updates weighted-average inventory balance, and appends an auditable stock_in movement.';

-- -----------------------------------------------------------------------------
-- 3. RPC: public.record_ingredient_stock_adjustment
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.record_ingredient_stock_adjustment(
  p_ingredient_id uuid,
  p_direction text,
  p_quantity numeric,
  p_reason text,
  p_idempotency_key uuid,
  p_notes text DEFAULT NULL
)
RETURNS TABLE (
  movement_id uuid,
  ingredient_id uuid,
  movement_type public.ingredient_movement_type,
  quantity_change numeric(14, 3),
  unit_cost_snapshot numeric(16, 4),
  value_change numeric(16, 2),
  quantity_before numeric(14, 3),
  quantity_after numeric(14, 3),
  value_before numeric(16, 2),
  value_after numeric(16, 2),
  weighted_avg_unit_cost numeric(16, 4),
  notes text,
  moved_at timestamptz,
  was_duplicate boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id uuid;
  v_ing_active boolean;
  v_direction text;
  v_qty numeric(14, 3);
  v_reason_clean text;
  v_notes_clean text;
  v_combined_notes text;
  v_qty_before numeric(14, 3);
  v_value_before numeric(16, 2);
  v_avg_unit_cost numeric(16, 4);
  v_movement_type public.ingredient_movement_type;
  v_qty_change numeric(14, 3);
  v_qty_after numeric(14, 3);
  v_value_change numeric(16, 2);
  v_value_after numeric(16, 2);
  v_value_deduct numeric(16, 2);
  v_avg_cost_after numeric(16, 4);
  v_existing public.ingredient_movements%ROWTYPE;
  v_inserted public.ingredient_movements%ROWTYPE;
BEGIN
  -- 1. Strict active-owner authorization
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to record ingredient stock adjustments.'
      USING ERRCODE = '42501';
  END IF;

  v_actor_id := auth.uid();

  -- 2. Validate required parameters
  IF p_ingredient_id IS NULL THEN
    RAISE EXCEPTION 'Ingredient ID is required.' USING ERRCODE = '22023';
  END IF;

  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Idempotency key is required.' USING ERRCODE = '22023';
  END IF;

  v_direction := lower(btrim(COALESCE(p_direction, '')));
  IF v_direction NOT IN ('increase', 'decrease') THEN
    RAISE EXCEPTION 'Adjustment direction must be either increase or decrease.'
      USING ERRCODE = '22023';
  END IF;

  IF p_quantity IS NULL
     OR p_quantity = 'NaN'::numeric
     OR p_quantity = 'Infinity'::numeric
     OR p_quantity = '-Infinity'::numeric
     OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Adjustment quantity must be a finite number greater than zero.'
      USING ERRCODE = '22023';
  END IF;

  IF p_quantity <> round(p_quantity, 3) THEN
    RAISE EXCEPTION 'Adjustment quantity cannot exceed 3 decimal places.'
      USING ERRCODE = '22023';
  END IF;

  IF p_quantity > 99999999999.999::numeric THEN
    RAISE EXCEPTION 'Adjustment quantity exceeds maximum allowed precision.'
      USING ERRCODE = '22023';
  END IF;

  v_qty := p_quantity::numeric(14, 3);

  v_reason_clean := NULLIF(btrim(COALESCE(p_reason, '')), '');
  IF v_reason_clean IS NULL THEN
    RAISE EXCEPTION 'A reason is required for every stock adjustment.'
      USING ERRCODE = '22023';
  END IF;

  IF char_length(v_reason_clean) > 120 THEN
    RAISE EXCEPTION 'Adjustment reason must be 120 characters or fewer.'
      USING ERRCODE = '22023';
  END IF;

  v_notes_clean := NULLIF(btrim(COALESCE(p_notes, '')), '');

  IF v_notes_clean IS NOT NULL THEN
    v_combined_notes := 'Reason: ' || v_reason_clean || ' | ' || v_notes_clean;
  ELSE
    v_combined_notes := 'Reason: ' || v_reason_clean;
  END IF;

  IF char_length(v_combined_notes) > 500 THEN
    RAISE EXCEPTION 'Combined adjustment reason and notes cannot exceed 500 characters.'
      USING ERRCODE = '22023';
  END IF;

  -- 3. Verify ingredient exists
  SELECT i.is_active
  INTO v_ing_active
  FROM public.ingredients AS i
  WHERE i.id = p_ingredient_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ingredient not found.' USING ERRCODE = 'P0002';
  END IF;

  -- 4. Lock stock balance row to serialize concurrent mutations
  SELECT b.quantity_on_hand, b.total_value
  INTO v_qty_before, v_value_before
  FROM public.ingredient_stock_balances AS b
  WHERE b.ingredient_id = p_ingredient_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ingredient stock balance record not found.' USING ERRCODE = 'P0002';
  END IF;

  -- 5. Idempotency check
  SELECT *
  INTO v_existing
  FROM public.ingredient_movements AS m
  WHERE m.reference_type = 'manual_adjustment'
    AND m.reference_id = p_idempotency_key;

  IF FOUND THEN
    IF v_existing.ingredient_id <> p_ingredient_id THEN
      RAISE EXCEPTION 'Duplicate idempotency key already used for a different ingredient.'
        USING ERRCODE = '23505';
    END IF;

    RETURN QUERY
    SELECT
      v_existing.id,
      v_existing.ingredient_id,
      v_existing.movement_type,
      v_existing.quantity_change,
      v_existing.unit_cost_snapshot,
      v_existing.value_change,
      v_existing.quantity_before,
      v_existing.quantity_after,
      v_existing.value_before,
      v_existing.value_after,
      CASE
        WHEN v_existing.quantity_after > 0
          THEN round(v_existing.value_after / v_existing.quantity_after, 4)::numeric(16, 4)
        ELSE 0::numeric(16, 4)
      END,
      v_existing.notes,
      v_existing.moved_at,
      true;
    RETURN;
  END IF;

  IF NOT v_ing_active THEN
    RAISE EXCEPTION 'Cannot adjust stock for an inactive ingredient.'
      USING ERRCODE = '22023';
  END IF;

  -- 6. Compute weighted-average valuation and enforce non-negative stock
  v_avg_unit_cost := CASE
    WHEN v_qty_before > 0 THEN round(v_value_before / v_qty_before, 4)::numeric(16, 4)
    ELSE 0::numeric(16, 4)
  END;

  IF v_direction = 'increase' THEN
    v_movement_type := 'adjustment_in'::public.ingredient_movement_type;
    v_qty_change := v_qty;
    v_qty_after := (v_qty_before + v_qty)::numeric(14, 3);
    v_value_change := round(v_qty * v_avg_unit_cost, 2)::numeric(16, 2);
    v_value_after := (v_value_before + v_value_change)::numeric(16, 2);
  ELSE
    IF v_qty > v_qty_before THEN
      RAISE EXCEPTION 'Insufficient stock: cannot decrease by % when only % is on hand.',
        v_qty, v_qty_before
        USING ERRCODE = '22023';
    END IF;

    v_movement_type := 'adjustment_out'::public.ingredient_movement_type;
    v_qty_change := -v_qty;
    v_qty_after := (v_qty_before - v_qty)::numeric(14, 3);

    -- Zero-stock-zero-value residual absorption invariant
    IF v_qty_after = 0 THEN
      v_value_after := 0::numeric(16, 2);
      v_value_change := -v_value_before;
    ELSE
      v_value_deduct := LEAST(v_value_before, round(v_qty * v_avg_unit_cost, 2)::numeric(16, 2));
      v_value_change := -v_value_deduct;
      v_value_after := (v_value_before + v_value_change)::numeric(16, 2);
    END IF;
  END IF;

  v_avg_cost_after := CASE
    WHEN v_qty_after > 0 THEN round(v_value_after / v_qty_after, 4)::numeric(16, 4)
    ELSE 0::numeric(16, 4)
  END;

  -- 7. Atomically update balance and append movement ledger entry
  UPDATE public.ingredient_stock_balances
  SET
    quantity_on_hand = v_qty_after,
    total_value = v_value_after
  WHERE public.ingredient_stock_balances.ingredient_id = p_ingredient_id;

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
    p_ingredient_id,
    v_movement_type,
    v_qty_change,
    v_avg_unit_cost,
    v_value_change,
    v_qty_before,
    v_qty_after,
    v_value_before,
    v_value_after,
    'manual_adjustment',
    p_idempotency_key,
    v_actor_id,
    v_combined_notes
  )
  RETURNING *
  INTO v_inserted;

  RETURN QUERY
  SELECT
    v_inserted.id,
    v_inserted.ingredient_id,
    v_inserted.movement_type,
    v_inserted.quantity_change,
    v_inserted.unit_cost_snapshot,
    v_inserted.value_change,
    v_inserted.quantity_before,
    v_inserted.quantity_after,
    v_inserted.value_before,
    v_inserted.value_after,
    v_avg_cost_after,
    v_inserted.notes,
    v_inserted.moved_at,
    false;
END;
$$;

COMMENT ON FUNCTION public.record_ingredient_stock_adjustment(uuid, text, numeric, text, uuid, text) IS
  'Owner-only atomic RPC that records an auditable raw ingredient stock increase or decrease adjustment with non-negative stock and zero-stock residual absorption enforcement.';

-- -----------------------------------------------------------------------------
-- 4. Least-Privilege Function Grants
-- -----------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.record_ingredient_stock_intake(uuid, numeric, numeric, uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_ingredient_stock_adjustment(uuid, text, numeric, text, uuid, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.record_ingredient_stock_intake(uuid, numeric, numeric, uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_ingredient_stock_adjustment(uuid, text, numeric, text, uuid, text) TO authenticated, service_role;
