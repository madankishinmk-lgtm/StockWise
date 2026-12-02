-- =============================================================================
-- StockWise Phase 3F.2 — Database Test Suite 6: Production Management RPC
-- =============================================================================
-- Executed via: npx supabase test db
-- Runs inside a transaction that rolls back cleanly after assertions complete.
-- Verifies all 26 Phase 3F.2 requirements:
--   1. Function privileges, search_path hardening, and operational-only return
--      columns (financial isolation).
--   2. Owner and Production Staff authorization; Cashier, inactive owner, and
--      anon rejection.
--   3. Successful atomic production with scaled batch quantities, ingredient
--      deduction, finished-product increment, production_batches,
--      production_consumptions, ingredient_movements, product_movements, and
--      movement reference matrix compliance.
--   4. Weighted-average costing and zero-stock-zero-value residual absorption.
--   5. Insufficient stock rejection with zero partial mutations (full rollback).
--   6. Inactive product, inactive ingredient, inactive recipe, missing recipe,
--      invalid batch count, and invalid idempotency key rejections.
--   7. Idempotency replay and conflicting idempotency reuse (cross-product and
--      cross-batch-count).
-- =============================================================================

BEGIN;

SELECT plan(30);

-- -----------------------------------------------------------------------------
-- 1. Privilege, search_path & Financial Column Isolation (3 assertions)
-- -----------------------------------------------------------------------------

SELECT is(
  has_function_privilege('authenticated', 'public.confirm_production(uuid, integer, text, text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.confirm_production(uuid, integer, text, text)', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.confirm_production(uuid, integer, text, text)', 'EXECUTE'),
  true,
  'confirm_production denies anon/PUBLIC and allows guarded authenticated execution'
);

SELECT is(
  (
    SELECT p.prosecdef AND COALESCE(p.proconfig @> ARRAY['search_path=""']::text[], false)
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'confirm_production'
  ),
  true,
  'confirm_production is SECURITY DEFINER with search_path=""'
);

-- Verify return signature contains NO financial columns
SELECT is(
  (
    SELECT count(*)::integer
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    CROSS JOIN LATERAL unnest(p.proargnames) AS arg_name
    WHERE n.nspname = 'public'
      AND p.proname = 'confirm_production'
      AND arg_name IN (
        'total_ingredient_cost',
        'unit_cost_snapshot',
        'total_cost',
        'value_before',
        'value_after',
        'value_change',
        'total_value'
      )
  ),
  0,
  'confirm_production return signature exposes zero financial columns'
);

-- Seed ephemeral auth users, profiles, products, ingredients, stock, and recipes
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('a3f00001-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p3f_owner@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a3f00001-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000000', 'authenticated', 'authenticated', 'p3f_prod@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a3f00001-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000000', 'authenticated', 'authenticated', 'p3f_cashier@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a3f00001-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000000', 'authenticated', 'authenticated', 'p3f_inactive@stockwise.test', 'x', now(), '{}', '{}', now(), now());

INSERT INTO public.profiles (id, full_name, role, status)
VALUES
  ('a3f00001-0000-4000-8000-000000000001', 'P3F Owner', 'owner', 'active'),
  ('a3f00001-0000-4000-8000-000000000002', 'P3F Baker', 'production_staff', 'active'),
  ('a3f00001-0000-4000-8000-000000000003', 'P3F Cashier', 'cashier', 'active'),
  ('a3f00001-0000-4000-8000-000000000004', 'P3F Inactive Owner', 'owner', 'inactive');

INSERT INTO public.products (id, code, name, selling_price, is_active)
VALUES
  ('b3f00001-0000-4000-8000-000000000001', 'P3F-CROIS', 'P3F Croissant', 18000, true),
  ('b3f00001-0000-4000-8000-000000000002', 'P3F-INACT', 'P3F Inactive Bread', 15000, false),
  ('b3f00001-0000-4000-8000-000000000003', 'P3F-NOREC', 'P3F No Recipe Cake', 25000, true),
  ('b3f00001-0000-4000-8000-000000000004', 'P3F-INREC', 'P3F Inactive Recipe Bun', 12000, true),
  ('b3f00001-0000-4000-8000-000000000005', 'P3F-INING', 'P3F Inactive Ing Roll', 14000, true);

INSERT INTO public.ingredients (id, code, name, base_unit, is_active)
VALUES
  ('c3f00001-0000-4000-8000-000000000001', 'P3F-FLOUR', 'P3F Flour', 'g', true),
  ('c3f00001-0000-4000-8000-000000000002', 'P3F-BUTTR', 'P3F Butter', 'g', true),
  ('c3f00001-0000-4000-8000-000000000003', 'P3F-OLD', 'P3F Inactive Spice', 'g', false);

-- Seed initial ingredient balances:
-- Flour: 3000 g @ total value 30000.01 (intentionally odd cent to test zero-stock residual absorption!)
-- Butter: 900 g @ total value 45000.00 (50.0000/g)
-- Old Spice: 500 g @ total value 5000.00
UPDATE public.ingredient_stock_balances
SET quantity_on_hand = 3000.000, total_value = 30000.01
WHERE ingredient_id = 'c3f00001-0000-4000-8000-000000000001';

UPDATE public.ingredient_stock_balances
SET quantity_on_hand = 900.000, total_value = 45000.00
WHERE ingredient_id = 'c3f00001-0000-4000-8000-000000000002';

UPDATE public.ingredient_stock_balances
SET quantity_on_hand = 500.000, total_value = 5000.00
WHERE ingredient_id = 'c3f00001-0000-4000-8000-000000000003';

-- Seed recipes:
-- P3F-CROIS: 10 pcs/batch => Flour 1000 g, Butter 300 g (active)
INSERT INTO public.recipe_items (product_id, ingredient_id, quantity_required, batch_output_quantity, is_active)
VALUES
  ('b3f00001-0000-4000-8000-000000000001', 'c3f00001-0000-4000-8000-000000000001', 1000, 10, true),
  ('b3f00001-0000-4000-8000-000000000001', 'c3f00001-0000-4000-8000-000000000002', 300, 10, true),
  ('b3f00001-0000-4000-8000-000000000002', 'c3f00001-0000-4000-8000-000000000001', 500, 5, true),
  ('b3f00001-0000-4000-8000-000000000004', 'c3f00001-0000-4000-8000-000000000001', 500, 5, false),
  ('b3f00001-0000-4000-8000-000000000005', 'c3f00001-0000-4000-8000-000000000003', 100, 5, true);

-- -----------------------------------------------------------------------------
-- 2. Unauthorized Role Rejection (2 assertions)
-- -----------------------------------------------------------------------------

SET LOCAL ROLE authenticated;

SELECT set_config('request.jwt.claim.sub', 'a3f00001-0000-4000-8000-000000000003', true);
SELECT throws_ok(
  $$SELECT * FROM public.confirm_production('b3f00001-0000-4000-8000-000000000001', 1, 'idem-cashier-0001', 'No access')$$,
  '42501',
  NULL,
  'Cashier cannot record production'
);

SELECT set_config('request.jwt.claim.sub', 'a3f00001-0000-4000-8000-000000000004', true);
SELECT throws_ok(
  $$SELECT * FROM public.confirm_production('b3f00001-0000-4000-8000-000000000001', 1, 'idem-inactive-0001', 'No access')$$,
  '42501',
  NULL,
  'Inactive owner cannot record production'
);

-- -----------------------------------------------------------------------------
-- 3. Input, Product, Recipe & Insufficient Stock Rejections (8 assertions)
-- -----------------------------------------------------------------------------

SELECT set_config('request.jwt.claim.sub', 'a3f00001-0000-4000-8000-000000000002', true);

SELECT throws_ok(
  $$SELECT * FROM public.confirm_production('b3f00001-0000-4000-8000-000000000001', 0, 'idem-bad-batch-001', NULL)$$,
  '22023',
  NULL,
  'Zero batch count is rejected'
);

SELECT throws_ok(
  $$SELECT * FROM public.confirm_production('b3f00001-0000-4000-8000-000000000001', 1, 'short', NULL)$$,
  '22023',
  NULL,
  'Short idempotency key (< 8 chars) is rejected'
);

SELECT throws_ok(
  $$SELECT * FROM public.confirm_production('b3f00001-0000-4000-8000-000000000002', 1, 'idem-inact-prod-01', NULL)$$,
  '22023',
  NULL,
  'Inactive product is rejected'
);

SELECT throws_ok(
  $$SELECT * FROM public.confirm_production('b3f00001-0000-4000-8000-000000000003', 1, 'idem-no-recipe-001', NULL)$$,
  'P0002',
  NULL,
  'Product without recipe is rejected'
);

SELECT throws_ok(
  $$SELECT * FROM public.confirm_production('b3f00001-0000-4000-8000-000000000004', 1, 'idem-inact-rec-001', NULL)$$,
  '22023',
  NULL,
  'Inactive recipe is rejected'
);

SELECT throws_ok(
  $$SELECT * FROM public.confirm_production('b3f00001-0000-4000-8000-000000000005', 1, 'idem-inact-ing-001', NULL)$$,
  '22023',
  NULL,
  'Recipe containing an inactive ingredient is rejected'
);

-- Insufficient stock: 4 batches requires 4000g flour (only 3000g available)
SELECT throws_ok(
  $$SELECT * FROM public.confirm_production('b3f00001-0000-4000-8000-000000000001', 4, 'idem-insuff-000001', NULL)$$,
  '22023',
  NULL,
  'Insufficient ingredient stock rejects production'
);

-- Verify ZERO partial mutations after insufficient stock failure
SELECT is(
  (SELECT quantity_on_hand FROM public.v_ingredient_stock_quantities WHERE ingredient_id = 'c3f00001-0000-4000-8000-000000000002'),
  900.000::numeric(14,3),
  'No partial ingredient deduction occurs after insufficient stock failure'
);

-- -----------------------------------------------------------------------------
-- 4. Production Staff Successful Execution, Scaling & Idempotency (10 assertions)
-- -----------------------------------------------------------------------------

-- Production Staff produces 2 batches of P3F-CROIS => 20 pcs, -2000g Flour, -600g Butter
SELECT results_eq(
  $$SELECT quantity_produced, was_duplicate, (reference_code ~ '^PRD-[0-9]{8}-[A-Z0-9]{12}$')
    FROM public.confirm_production('b3f00001-0000-4000-8000-000000000001', 2, 'idem-crois-batch-001', 'Morning bake')$$,
  $$VALUES (20, false, true)$$,
  'Production staff records 2 batches (20 pcs) with valid server-generated reference code'
);

-- Verify ingredient deductions via operational view
SELECT is(
  (SELECT quantity_on_hand FROM public.v_ingredient_stock_quantities WHERE ingredient_id = 'c3f00001-0000-4000-8000-000000000001'),
  1000.000::numeric(14,3),
  'Flour balance deducted from 3000g to 1000g'
);

SELECT is(
  (SELECT quantity_on_hand FROM public.v_ingredient_stock_quantities WHERE ingredient_id = 'c3f00001-0000-4000-8000-000000000002'),
  300.000::numeric(14,3),
  'Butter balance deducted from 900g to 300g'
);

-- Verify finished product stock increased to 20 pcs
SELECT is(
  (SELECT quantity_on_hand FROM public.v_product_stock_quantities WHERE product_id = 'b3f00001-0000-4000-8000-000000000001'),
  20,
  'Finished product stock increased from 0 to 20 pcs'
);

-- Verify production_consumptions created (2 lines)
SELECT is(
  (
    SELECT count(*)::integer
    FROM public.v_production_consumptions_operational AS pc
    JOIN public.v_production_batches_operational AS pb ON pb.id = pc.production_batch_id
    WHERE pb.idempotency_key = 'idem-crois-batch-001'
  ),
  2,
  'Two production_consumptions records created for the batch'
);

-- Verify ingredient_movements created with production_consumption & production_batch ref
SELECT is(
  (
    SELECT count(*)::integer
    FROM public.v_ingredient_movements_operational AS im
    JOIN public.v_production_batches_operational AS pb ON pb.id = im.reference_id
    WHERE pb.idempotency_key = 'idem-crois-batch-001'
      AND im.movement_type = 'production_consumption'
      AND im.reference_type = 'production_batch'
  ),
  2,
  'Two ingredient_movements recorded with movement_type=production_consumption and reference_type=production_batch'
);

-- Verify product_movements created with production_output & production_batch ref
SELECT is(
  (
    SELECT count(*)::integer
    FROM public.v_product_movements_operational AS pm
    JOIN public.v_production_batches_operational AS pb ON pb.id = pm.reference_id
    WHERE pb.idempotency_key = 'idem-crois-batch-001'
      AND pm.movement_type = 'production_output'
      AND pm.reference_type = 'production_batch'
      AND pm.quantity_change = 20
  ),
  1,
  'One product_movements record created with movement_type=production_output and +20 qty'
);

-- Idempotent replay returns was_duplicate = true without double-deducting
SELECT results_eq(
  $$SELECT quantity_produced, was_duplicate
    FROM public.confirm_production('b3f00001-0000-4000-8000-000000000001', 2, 'idem-crois-batch-001', 'Morning bake')$$,
  $$VALUES (20, true)$$,
  'Idempotency replay returns was_duplicate=true without mutating stock'
);

-- Conflicting idempotency reuse: different product => 23505
SELECT throws_ok(
  $$SELECT * FROM public.confirm_production('b3f00001-0000-4000-8000-000000000003', 1, 'idem-crois-batch-001', NULL)$$,
  '23505',
  NULL,
  'Conflicting idempotency reuse for a different product is rejected'
);

-- Conflicting idempotency reuse: different batch count => 23505
SELECT throws_ok(
  $$SELECT * FROM public.confirm_production('b3f00001-0000-4000-8000-000000000001', 1, 'idem-crois-batch-001', NULL)$$,
  '23505',
  NULL,
  'Conflicting idempotency reuse with a different batch count is rejected'
);

-- -----------------------------------------------------------------------------
-- 5. Owner Execution, Zero-Stock Residual Absorption & Cost Verification (7 assertions)
-- -----------------------------------------------------------------------------

SELECT set_config('request.jwt.claim.sub', 'a3f00001-0000-4000-8000-000000000001', true);

-- Owner produces final 1 batch (10 pcs) consuming exact remaining 1000g Flour + 300g Butter
SELECT results_eq(
  $$SELECT quantity_produced, was_duplicate
    FROM public.confirm_production('b3f00001-0000-4000-8000-000000000001', 1, 'idem-crois-batch-002', 'Final batch')$$,
  $$VALUES (10, false)$$,
  'Active owner records final batch consuming exact remaining stock'
);

-- Verify zero-stock-zero-value residual absorption on Flour (started at 30000.01)
SELECT results_eq(
  $$SELECT quantity_on_hand, total_value
    FROM public.get_owner_ingredient_stock_balances()
    WHERE ingredient_id = 'c3f00001-0000-4000-8000-000000000001'$$,
  $$VALUES (0.000::numeric(14,3), 0.00::numeric(16,2))$$,
  'Zero-stock residual value absorbed to exact 0.00 on Flour'
);

SELECT results_eq(
  $$SELECT quantity_on_hand, total_value
    FROM public.get_owner_ingredient_stock_balances()
    WHERE ingredient_id = 'c3f00001-0000-4000-8000-000000000002'$$,
  $$VALUES (0.000::numeric(14,3), 0.00::numeric(16,2))$$,
  'Zero-stock residual value absorbed to exact 0.00 on Butter'
);

-- Verify exact conservation of total value: 30000.01 + 45000.00 = 75000.01 transferred to finished product balance!
SELECT results_eq(
  $$SELECT quantity_on_hand, total_value
    FROM public.get_owner_product_stock_balances()
    WHERE product_id = 'b3f00001-0000-4000-8000-000000000001'$$,
  $$VALUES (30, 75000.01::numeric(16,2))$$,
  'Total ingredient value (75000.01) conserved exactly in finished product stock valuation'
);

-- Verify historical batch cost persisted internally for Owner
SELECT is(
  (
    SELECT sum(total_ingredient_cost)
    FROM public.get_owner_production_batches()
    WHERE product_id = 'b3f00001-0000-4000-8000-000000000001'
  ),
  75000.01::numeric,
  'Sum of historical production batch costs equals exact consumed ingredient value'
);

-- Verify Production Staff still cannot access owner financial functions
SELECT set_config('request.jwt.claim.sub', 'a3f00001-0000-4000-8000-000000000002', true);
SELECT throws_ok(
  $$SELECT * FROM public.get_owner_production_batches()$$,
  '42501',
  NULL,
  'Production staff remains denied access to financial production batch costs'
);

-- Verify Cashier sees 0 rows in operational production views
SELECT set_config('request.jwt.claim.sub', 'a3f00001-0000-4000-8000-000000000003', true);
SELECT is(
  (SELECT count(*)::integer FROM public.v_production_batches_operational),
  0,
  'Cashier sees 0 operational production batches'
);

SELECT * FROM finish();

ROLLBACK;
