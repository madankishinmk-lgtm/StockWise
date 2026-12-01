-- =============================================================================
-- StockWise Phase 3E — Migration 7: Recipe Batch Output, Status & Atomic RPCs
-- =============================================================================
-- Extends `public.recipe_items` while preserving the 12-table architecture and
-- full backward compatibility with all existing constraints, RLS policies, and
-- pgTAP assertions:
--   1. Adds `batch_output_quantity integer NOT NULL DEFAULT 1 CHECK (> 0)`.
--   2. Adds `is_active boolean NOT NULL DEFAULT true` for soft deactivation.
--   3. Adds `public.save_product_recipe(...)` — Owner-only atomic RPC for
--      creating or editing a product's complete recipe (batch output +
--      ingredient list) with row-level locking, duplicate ingredient guard,
--      active product/ingredient checks, and finite numeric validation.
--   4. Adds `public.set_product_recipe_active_status(...)` — Owner-only atomic
--      RPC for soft-deactivating or reactivating a product's recipe without
--      hard deletion.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Extend public.recipe_items with Batch Output Quantity & Soft Status
-- -----------------------------------------------------------------------------

ALTER TABLE public.recipe_items
  ADD COLUMN IF NOT EXISTS batch_output_quantity integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

ALTER TABLE public.recipe_items
  DROP CONSTRAINT IF EXISTS chk_recipe_items_batch_output_positive,
  ADD CONSTRAINT chk_recipe_items_batch_output_positive
    CHECK (batch_output_quantity > 0);

COMMENT ON COLUMN public.recipe_items.batch_output_quantity IS
  'Positive integer number of finished product pieces produced by one recipe batch (integer, > 0). Synchronized across all items of a product recipe.';
COMMENT ON COLUMN public.recipe_items.is_active IS
  'Soft-deactivation flag for the product recipe; deactivated recipes cannot be used in new production batches.';

CREATE INDEX IF NOT EXISTS idx_recipe_items_product_active
  ON public.recipe_items (product_id, is_active);

-- -----------------------------------------------------------------------------
-- 2. RPC: public.save_product_recipe
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.save_product_recipe(
  p_product_id uuid,
  p_batch_output_quantity integer,
  p_items jsonb,
  p_mode text DEFAULT 'create'
)
RETURNS TABLE (
  product_id uuid,
  batch_output_quantity integer,
  is_active boolean,
  ingredient_count integer,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_mode text;
  v_product_active boolean;
  v_existing_count integer;
  v_preserved_active boolean;
  v_item jsonb;
  v_ing_id_text text;
  v_ing_id uuid;
  v_qty_text text;
  v_qty numeric;
  v_ing_active boolean;
  v_seen_ids uuid[] := ARRAY[]::uuid[];
  v_existing_ing_ids uuid[] := ARRAY[]::uuid[];
  v_now timestamptz;
BEGIN
  -- 1. Strict active-owner authorization
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to manage recipes.'
      USING ERRCODE = '42501';
  END IF;

  -- 2. Validate scalar inputs
  IF p_product_id IS NULL THEN
    RAISE EXCEPTION 'Product ID is required.' USING ERRCODE = '22023';
  END IF;

  v_mode := lower(btrim(COALESCE(p_mode, '')));
  IF v_mode NOT IN ('create', 'edit') THEN
    RAISE EXCEPTION 'Recipe save mode must be either create or edit.'
      USING ERRCODE = '22023';
  END IF;

  IF p_batch_output_quantity IS NULL OR p_batch_output_quantity <= 0 THEN
    RAISE EXCEPTION 'Batch output quantity must be a whole number greater than zero.'
      USING ERRCODE = '22023';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'A recipe must include at least one ingredient.'
      USING ERRCODE = '22023';
  END IF;

  -- 3. Lock parent product row to serialize concurrent recipe mutations
  SELECT p.is_active
  INTO v_product_active
  FROM public.products AS p
  WHERE p.id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected product was not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT
    count(*)::integer,
    COALESCE(bool_and(r.is_active), true),
    COALESCE(array_agg(r.ingredient_id), ARRAY[]::uuid[])
  INTO v_existing_count, v_preserved_active, v_existing_ing_ids
  FROM public.recipe_items AS r
  WHERE r.product_id = p_product_id;

  IF v_mode = 'create' THEN
    IF NOT v_product_active THEN
      RAISE EXCEPTION 'Cannot create a recipe for an inactive product.'
        USING ERRCODE = '22023';
    END IF;

    IF v_existing_count > 0 THEN
      RAISE EXCEPTION 'A recipe already exists for this product. Edit the existing recipe instead.'
        USING ERRCODE = '23505';
    END IF;

    v_preserved_active := true;
  ELSE
    IF v_existing_count = 0 THEN
      RAISE EXCEPTION 'Recipe not found for this product.' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  -- 4. Validate all ingredient items before mutating anything
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Each recipe item must be an object.' USING ERRCODE = '22023';
    END IF;

    v_ing_id_text := btrim(COALESCE(v_item->>'ingredient_id', ''));
    BEGIN
      v_ing_id := v_ing_id_text::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Invalid ingredient ID in recipe items.' USING ERRCODE = '22023';
    END;

    IF v_ing_id = ANY(v_seen_ids) THEN
      RAISE EXCEPTION 'Duplicate ingredient detected in recipe. Each ingredient may appear only once.'
        USING ERRCODE = '23505';
    END IF;
    v_seen_ids := array_append(v_seen_ids, v_ing_id);

    v_qty_text := btrim(COALESCE(v_item->>'quantity_required', ''));
    IF v_qty_text = '' THEN
      RAISE EXCEPTION 'Ingredient quantity is required.' USING ERRCODE = '22023';
    END IF;

    BEGIN
      v_qty := v_qty_text::numeric;
    EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
      RAISE EXCEPTION 'Ingredient quantity must be a valid finite number.' USING ERRCODE = '22023';
    END;

    IF v_qty = 'NaN'::numeric
       OR v_qty = 'Infinity'::numeric
       OR v_qty = '-Infinity'::numeric
       OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Ingredient quantity must be a finite number greater than zero.'
        USING ERRCODE = '22023';
    END IF;

    IF v_qty <> round(v_qty, 3) THEN
      RAISE EXCEPTION 'Ingredient quantity cannot exceed 3 decimal places.'
        USING ERRCODE = '22023';
    END IF;

    IF v_qty > 99999999999.999::numeric THEN
      RAISE EXCEPTION 'Ingredient quantity exceeds maximum allowed precision.'
        USING ERRCODE = '22023';
    END IF;

    SELECT i.is_active
    INTO v_ing_active
    FROM public.ingredients AS i
    WHERE i.id = v_ing_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'One or more selected ingredients were not found.'
        USING ERRCODE = 'P0002';
    END IF;

    -- Active ingredient required on create, and for any newly added ingredient on edit
    IF NOT v_ing_active AND (v_mode = 'create' OR NOT (v_ing_id = ANY(v_existing_ing_ids))) THEN
      RAISE EXCEPTION 'Cannot add an inactive ingredient to a recipe.'
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  -- 5. Atomically synchronize recipe_items for p_product_id
  DELETE FROM public.recipe_items AS r
  WHERE r.product_id = p_product_id
    AND NOT (r.ingredient_id = ANY(v_seen_ids));

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_ing_id := (btrim(v_item->>'ingredient_id'))::uuid;
    v_qty := (btrim(v_item->>'quantity_required'))::numeric(14, 3);

    INSERT INTO public.recipe_items (
      product_id,
      ingredient_id,
      quantity_required,
      batch_output_quantity,
      is_active
    )
    VALUES (
      p_product_id,
      v_ing_id,
      v_qty,
      p_batch_output_quantity,
      v_preserved_active
    )
    ON CONFLICT ON CONSTRAINT uq_recipe_items_product_ingredient
    DO UPDATE SET
      quantity_required = EXCLUDED.quantity_required,
      batch_output_quantity = EXCLUDED.batch_output_quantity,
      is_active = EXCLUDED.is_active;
  END LOOP;

  SELECT max(r.updated_at)
  INTO v_now
  FROM public.recipe_items AS r
  WHERE r.product_id = p_product_id;

  RETURN QUERY
  SELECT
    p_product_id,
    p_batch_output_quantity,
    v_preserved_active,
    array_length(v_seen_ids, 1)::integer,
    COALESCE(v_now, now());
END;
$$;

COMMENT ON FUNCTION public.save_product_recipe(uuid, integer, jsonb, text) IS
  'Owner-only atomic RPC that creates or edits a product recipe (batch output + ingredient lines) with row locking, duplicate-ingredient prevention, and active-record checks.';

-- -----------------------------------------------------------------------------
-- 3. RPC: public.set_product_recipe_active_status
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_product_recipe_active_status(
  p_product_id uuid,
  p_is_active boolean
)
RETURNS TABLE (
  product_id uuid,
  is_active boolean,
  ingredient_count integer,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_updated_count integer;
  v_now timestamptz;
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to change recipe status.'
      USING ERRCODE = '42501';
  END IF;

  IF p_product_id IS NULL THEN
    RAISE EXCEPTION 'Product ID is required.' USING ERRCODE = '22023';
  END IF;

  IF p_is_active IS NULL THEN
    RAISE EXCEPTION 'Target active status is required.' USING ERRCODE = '22023';
  END IF;

  -- Lock parent product row
  PERFORM 1
  FROM public.products AS p
  WHERE p.id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found.' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.recipe_items AS r
  SET is_active = p_is_active
  WHERE r.product_id = p_product_id;

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;

  IF v_updated_count = 0 THEN
    RAISE EXCEPTION 'Recipe not found for this product.' USING ERRCODE = 'P0002';
  END IF;

  SELECT max(r.updated_at)
  INTO v_now
  FROM public.recipe_items AS r
  WHERE r.product_id = p_product_id;

  RETURN QUERY
  SELECT
    p_product_id,
    p_is_active,
    v_updated_count,
    COALESCE(v_now, now());
END;
$$;

COMMENT ON FUNCTION public.set_product_recipe_active_status(uuid, boolean) IS
  'Owner-only atomic RPC that soft-deactivates or reactivates all recipe items for a product without hard deletion.';

-- -----------------------------------------------------------------------------
-- 4. Least-Privilege Function Grants
-- -----------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.save_product_recipe(uuid, integer, jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_product_recipe_active_status(uuid, boolean) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.save_product_recipe(uuid, integer, jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_product_recipe_active_status(uuid, boolean) TO authenticated, service_role;
