-- =============================================================================
-- StockWise Phase 4.2 — Migration 9: Atomic Sales / POS RPC (`complete_sale`)
-- =============================================================================
-- Adds:
--   `public.complete_sale(p_items jsonb, p_idempotency_key text, p_notes text DEFAULT NULL)`
--
-- Security & Integrity Guarantees:
--   - Preserves the exact 12-table architecture (no new tables).
--   - SECURITY DEFINER with explicit `SET search_path = ''`.
--   - `REVOKE ALL` from PUBLIC and anon; `GRANT EXECUTE` to authenticated and
--     service_role, guarded internally by:
--     `public.has_active_role(ARRAY['owner', 'cashier']::public.user_role[])`.
--   - Rejects unexpected fields (such as client-supplied prices, totals, or COGS)
--     and validates non-empty cart, unique product UUIDs, positive integer
--     quantities, idempotency key (8..128 chars), and notes (<= 500 chars).
--   - Deterministic row-level locking (`ORDER BY product_id ASC FOR UPDATE`) on
--     `public.products` and `public.product_stock_balances` to prevent deadlocks
--     and concurrent overselling.
--   - Deducts finished-product inventory ONLY (never touches raw ingredients).
--   - Exact PostgreSQL `NUMERIC` server-side pricing and weighted-average COGS
--     with zero-stock-zero-value residual absorption.
--   - Idempotent via `public.sales.idempotency_key` with conflict detection
--     (SQLSTATE `23505`) when reused for a different cart.
--   - Financial data isolation: returns operational columns ONLY (never exposes
--     total_cogs, line_cogs, unit_cost_snapshot, or total_value).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.complete_sale(
  p_items jsonb,
  p_idempotency_key text,
  p_notes text DEFAULT NULL
)
RETURNS TABLE (
  sale_id uuid,
  reference_code text,
  sold_by uuid,
  total_revenue numeric(16, 2),
  notes text,
  sold_at timestamptz,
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
  v_item jsonb;
  v_key text;
  v_prod_id_text text;
  v_prod_id uuid;
  v_qty_text text;
  v_qty integer;
  v_seen_ids uuid[] := ARRAY[]::uuid[];
  v_existing_sale public.sales%ROWTYPE;
  v_existing_item_count integer;
  v_matching_item_count integer;
  v_sale_id uuid;
  v_reference_code text;
  v_sold_at timestamptz;
  v_total_revenue numeric(16, 2) := 0;
  v_total_cogs numeric(16, 2) := 0;
  v_line_revenue numeric(16, 2);
  v_avg_unit_cost numeric(16, 4);
  v_line_cogs numeric(16, 2);
  v_qty_after integer;
  v_val_after numeric(16, 2);
  v_rec record;
BEGIN
  -- 1. Strict active-role authorization (Owner or Cashier only)
  IF NOT public.has_active_role(ARRAY['owner', 'cashier']::public.user_role[]) THEN
    RAISE EXCEPTION 'Forbidden: active owner or cashier role required to complete sales.'
      USING ERRCODE = '42501';
  END IF;

  v_actor_id := auth.uid();

  -- 2. Validate scalar parameters
  v_idempotency_key := btrim(COALESCE(p_idempotency_key, ''));
  IF char_length(v_idempotency_key) < 8 OR char_length(v_idempotency_key) > 128 THEN
    RAISE EXCEPTION 'Idempotency key must be between 8 and 128 characters.'
      USING ERRCODE = '22023';
  END IF;

  v_notes_clean := NULLIF(btrim(COALESCE(p_notes, '')), '');
  IF v_notes_clean IS NOT NULL AND char_length(v_notes_clean) > 500 THEN
    RAISE EXCEPTION 'Sale notes cannot exceed 500 characters.'
      USING ERRCODE = '22023';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Sale must include at least one product item.'
      USING ERRCODE = '22023';
  END IF;

  -- 3. Validate every cart item strictly (reject unexpected fields, duplicates, non-integers)
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Each sale item must be a JSON object.'
        USING ERRCODE = '22023';
    END IF;

    -- Reject unexpected fields (e.g., client-supplied prices, totals, or COGS)
    FOR v_key IN SELECT jsonb_object_keys(v_item)
    LOOP
      IF v_key NOT IN ('product_id', 'quantity_sold') THEN
        RAISE EXCEPTION 'Unexpected field "%" in sale item.', v_key
          USING ERRCODE = '22023';
      END IF;
    END LOOP;

    v_prod_id_text := btrim(COALESCE(v_item->>'product_id', ''));
    BEGIN
      v_prod_id := v_prod_id_text::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Invalid product ID in sale items.' USING ERRCODE = '22023';
    END;

    IF v_prod_id = ANY(v_seen_ids) THEN
      RAISE EXCEPTION 'Duplicate product detected in cart. Combine quantities into a single line.'
        USING ERRCODE = '23505';
    END IF;
    v_seen_ids := array_append(v_seen_ids, v_prod_id);

    v_qty_text := btrim(COALESCE(v_item->>'quantity_sold', ''));
    IF v_qty_text !~ '^[0-9]{1,9}$' THEN
      RAISE EXCEPTION 'Quantity sold must be a positive whole number.'
        USING ERRCODE = '22023';
    END IF;

    v_qty := v_qty_text::integer;
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Quantity sold must be greater than zero.'
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  -- 4. Deterministic row-level locking (ORDER BY id / product_id ASC FOR UPDATE)
  --    Prevents deadlocks when concurrent cashiers sell overlapping products.
  PERFORM p.id
  FROM public.products AS p
  WHERE p.id = ANY(v_seen_ids)
  ORDER BY p.id ASC
  FOR UPDATE;

  PERFORM psb.product_id
  FROM public.product_stock_balances AS psb
  WHERE psb.product_id = ANY(v_seen_ids)
  ORDER BY psb.product_id ASC
  FOR UPDATE;

  -- 5. Idempotency check (after deterministic locks)
  SELECT *
  INTO v_existing_sale
  FROM public.sales AS s
  WHERE s.idempotency_key = v_idempotency_key;

  IF FOUND THEN
    SELECT count(*)::integer
    INTO v_existing_item_count
    FROM public.sale_items AS si
    WHERE si.sale_id = v_existing_sale.id;

    SELECT count(*)::integer
    INTO v_matching_item_count
    FROM public.sale_items AS si
    JOIN (
      SELECT
        (btrim(elem->>'product_id'))::uuid AS req_product_id,
        (btrim(elem->>'quantity_sold'))::integer AS req_qty
      FROM jsonb_array_elements(p_items) AS elem
    ) AS req
      ON req.req_product_id = si.product_id
     AND req.req_qty = si.quantity_sold
    WHERE si.sale_id = v_existing_sale.id;

    IF v_existing_item_count <> array_length(v_seen_ids, 1)
       OR v_matching_item_count <> array_length(v_seen_ids, 1) THEN
      RAISE EXCEPTION 'Conflicting idempotency key: already used for a different sale cart.'
        USING ERRCODE = '23505';
    END IF;

    RETURN QUERY
    SELECT
      v_existing_sale.id,
      v_existing_sale.reference_code,
      v_existing_sale.sold_by,
      v_existing_sale.total_revenue,
      v_existing_sale.notes,
      v_existing_sale.sold_at,
      true;
    RETURN;
  END IF;

  -- 6. Validate ALL products (exists, active, price > 0, sufficient finished stock)
  --    and pre-compute authoritative total_revenue & total_cogs BEFORE any mutations.
  FOR v_rec IN
    SELECT
      req.req_product_id AS product_id,
      req.req_qty AS quantity_sold,
      p.id AS found_product_id,
      p.code AS product_code,
      p.name AS product_name,
      p.is_active AS product_is_active,
      p.selling_price,
      psb.product_id AS found_balance_id,
      psb.quantity_on_hand,
      psb.total_value
    FROM (
      SELECT
        (btrim(elem->>'product_id'))::uuid AS req_product_id,
        (btrim(elem->>'quantity_sold'))::integer AS req_qty
      FROM jsonb_array_elements(p_items) AS elem
    ) AS req
    LEFT JOIN public.products AS p ON p.id = req.req_product_id
    LEFT JOIN public.product_stock_balances AS psb ON psb.product_id = req.req_product_id
    ORDER BY req.req_product_id ASC
  LOOP
    IF v_rec.found_product_id IS NULL THEN
      RAISE EXCEPTION 'One or more selected products were not found.'
        USING ERRCODE = 'P0002';
    END IF;

    IF NOT v_rec.product_is_active THEN
      RAISE EXCEPTION 'Cannot sell inactive product "%" (%).',
        v_rec.product_name, v_rec.product_code
        USING ERRCODE = '22023';
    END IF;

    IF v_rec.selling_price IS NULL OR v_rec.selling_price <= 0 THEN
      RAISE EXCEPTION 'Product "%" (%) does not have a valid selling price.',
        v_rec.product_name, v_rec.product_code
        USING ERRCODE = '22023';
    END IF;

    IF v_rec.found_balance_id IS NULL THEN
      RAISE EXCEPTION 'Finished stock balance record not found for product "%" (%).',
        v_rec.product_name, v_rec.product_code
        USING ERRCODE = 'P0002';
    END IF;

    IF v_rec.quantity_on_hand < v_rec.quantity_sold THEN
      RAISE EXCEPTION 'Insufficient stock for product "%" (%): requested %, available %.',
        v_rec.product_name, v_rec.product_code, v_rec.quantity_sold, v_rec.quantity_on_hand
        USING ERRCODE = '22023';
    END IF;

    v_line_revenue := round(v_rec.quantity_sold::numeric * v_rec.selling_price, 2)::numeric(16, 2);
    v_total_revenue := (v_total_revenue + v_line_revenue)::numeric(16, 2);

    v_avg_unit_cost := CASE
      WHEN v_rec.quantity_on_hand > 0
        THEN round(v_rec.total_value / v_rec.quantity_on_hand::numeric, 4)::numeric(16, 4)
      ELSE 0::numeric(16, 4)
    END;

    v_qty_after := v_rec.quantity_on_hand - v_rec.quantity_sold;

    -- Zero-stock-zero-value residual absorption invariant
    IF v_qty_after = 0 THEN
      v_line_cogs := v_rec.total_value;
    ELSE
      v_line_cogs := LEAST(
        v_rec.total_value,
        round(v_rec.quantity_sold::numeric * v_avg_unit_cost, 2)::numeric(16, 2)
      );
    END IF;

    v_total_cogs := (v_total_cogs + v_line_cogs)::numeric(16, 2);
  END LOOP;

  -- 7. Generate server-side reference code and insert public.sales header
  v_sale_id := gen_random_uuid();
  v_reference_code :=
    'SAL-' ||
    to_char(now() AT TIME ZONE 'UTC', 'YYYYMMDD') ||
    '-' ||
    upper(substring(replace(v_sale_id::text, '-', '') FROM 1 FOR 12));

  INSERT INTO public.sales (
    id,
    reference_code,
    sold_by,
    total_revenue,
    total_cogs,
    notes,
    idempotency_key
  )
  VALUES (
    v_sale_id,
    v_reference_code,
    v_actor_id,
    v_total_revenue,
    v_total_cogs,
    v_notes_clean,
    v_idempotency_key
  )
  RETURNING public.sales.sold_at
  INTO v_sold_at;

  -- 8. Atomically insert public.sale_items, deduct public.product_stock_balances,
  --    and append public.product_movements (deterministic product_id ASC order).
  FOR v_rec IN
    SELECT
      req.req_product_id AS product_id,
      req.req_qty AS quantity_sold,
      p.selling_price,
      psb.quantity_on_hand,
      psb.total_value
    FROM (
      SELECT
        (btrim(elem->>'product_id'))::uuid AS req_product_id,
        (btrim(elem->>'quantity_sold'))::integer AS req_qty
      FROM jsonb_array_elements(p_items) AS elem
    ) AS req
    JOIN public.products AS p ON p.id = req.req_product_id
    JOIN public.product_stock_balances AS psb ON psb.product_id = req.req_product_id
    ORDER BY req.req_product_id ASC
  LOOP
    v_line_revenue := round(v_rec.quantity_sold::numeric * v_rec.selling_price, 2)::numeric(16, 2);
    v_avg_unit_cost := CASE
      WHEN v_rec.quantity_on_hand > 0
        THEN round(v_rec.total_value / v_rec.quantity_on_hand::numeric, 4)::numeric(16, 4)
      ELSE 0::numeric(16, 4)
    END;

    v_qty_after := v_rec.quantity_on_hand - v_rec.quantity_sold;

    IF v_qty_after = 0 THEN
      v_line_cogs := v_rec.total_value;
      v_val_after := 0::numeric(16, 2);
    ELSE
      v_line_cogs := LEAST(
        v_rec.total_value,
        round(v_rec.quantity_sold::numeric * v_avg_unit_cost, 2)::numeric(16, 2)
      );
      v_val_after := (v_rec.total_value - v_line_cogs)::numeric(16, 2);
    END IF;

    INSERT INTO public.sale_items (
      sale_id,
      product_id,
      quantity_sold,
      unit_price_snapshot,
      unit_cost_snapshot,
      line_revenue,
      line_cogs
    )
    VALUES (
      v_sale_id,
      v_rec.product_id,
      v_rec.quantity_sold,
      v_rec.selling_price,
      v_avg_unit_cost,
      v_line_revenue,
      v_line_cogs
    );

    UPDATE public.product_stock_balances AS psb
    SET
      quantity_on_hand = v_qty_after,
      total_value = v_val_after
    WHERE psb.product_id = v_rec.product_id;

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
      v_rec.product_id,
      'sale_deduction'::public.product_movement_type,
      -v_rec.quantity_sold,
      v_avg_unit_cost,
      -v_line_cogs,
      v_rec.quantity_on_hand,
      v_qty_after,
      v_rec.total_value,
      v_val_after,
      'sale',
      v_sale_id,
      v_actor_id,
      v_notes_clean
    );
  END LOOP;

  -- 9. Return operational receipt ONLY (COGS & costing columns intentionally excluded)
  RETURN QUERY
  SELECT
    v_sale_id,
    v_reference_code,
    v_actor_id,
    v_total_revenue,
    v_notes_clean,
    v_sold_at,
    false;
END;
$$;

COMMENT ON FUNCTION public.complete_sale(jsonb, text, text) IS
  'Atomic POS sale RPC for active Owner and Cashier. Deducts finished product stock only, preserves server-side prices and weighted-average COGS internally, and returns operational receipt only.';

REVOKE ALL ON FUNCTION public.complete_sale(jsonb, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_sale(jsonb, text, text) TO authenticated, service_role;
