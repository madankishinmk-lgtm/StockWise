-- =============================================================================
-- StockWise Phase 2A — Database Test Suite 1: Schema, Keys, RLS & Constraints
-- =============================================================================
-- Executed via: npx supabase test db
-- Runs inside a transaction that rolls back cleanly after assertions complete.
-- =============================================================================

BEGIN;

SELECT plan(98);

-- -----------------------------------------------------------------------------
-- 1. Verify Exact 12 Application Tables Exist (13 assertions)
-- -----------------------------------------------------------------------------

SELECT is(
  (
    SELECT count(*)::integer
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
  ),
  12,
  'public schema has exactly 12 application base tables'
);

SELECT has_table('public', 'profiles', 'Table profiles exists');
SELECT has_table('public', 'ingredients', 'Table ingredients exists');
SELECT has_table('public', 'products', 'Table products exists');
SELECT has_table('public', 'recipe_items', 'Table recipe_items exists');
SELECT has_table('public', 'ingredient_stock_balances', 'Table ingredient_stock_balances exists');
SELECT has_table('public', 'product_stock_balances', 'Table product_stock_balances exists');
SELECT has_table('public', 'ingredient_movements', 'Table ingredient_movements exists');
SELECT has_table('public', 'product_movements', 'Table product_movements exists');
SELECT has_table('public', 'production_batches', 'Table production_batches exists');
SELECT has_table('public', 'production_consumptions', 'Table production_consumptions exists');
SELECT has_table('public', 'sales', 'Table sales exists');
SELECT has_table('public', 'sale_items', 'Table sale_items exists');

-- -----------------------------------------------------------------------------
-- 2. Verify Primary Keys on All 12 Tables (12 assertions)
-- -----------------------------------------------------------------------------

SELECT col_is_pk('public', 'profiles', 'id', 'profiles.id is primary key');
SELECT col_is_pk('public', 'ingredients', 'id', 'ingredients.id is primary key');
SELECT col_is_pk('public', 'products', 'id', 'products.id is primary key');
SELECT col_is_pk('public', 'recipe_items', 'id', 'recipe_items.id is primary key');
SELECT col_is_pk('public', 'ingredient_stock_balances', 'ingredient_id', 'ingredient_stock_balances.ingredient_id is primary key');
SELECT col_is_pk('public', 'product_stock_balances', 'product_id', 'product_stock_balances.product_id is primary key');
SELECT col_is_pk('public', 'ingredient_movements', 'id', 'ingredient_movements.id is primary key');
SELECT col_is_pk('public', 'product_movements', 'id', 'product_movements.id is primary key');
SELECT col_is_pk('public', 'production_batches', 'id', 'production_batches.id is primary key');
SELECT col_is_pk('public', 'production_consumptions', 'id', 'production_consumptions.id is primary key');
SELECT col_is_pk('public', 'sales', 'id', 'sales.id is primary key');
SELECT col_is_pk('public', 'sale_items', 'id', 'sale_items.id is primary key');

-- -----------------------------------------------------------------------------
-- 3. Verify Critical Foreign Keys (13 assertions)
-- -----------------------------------------------------------------------------

SELECT fk_ok('public', 'profiles', 'id', 'auth', 'users', 'id', 'profiles.id references auth.users.id');
SELECT fk_ok('public', 'recipe_items', 'product_id', 'public', 'products', 'id', 'recipe_items.product_id references products.id');
SELECT fk_ok('public', 'recipe_items', 'ingredient_id', 'public', 'ingredients', 'id', 'recipe_items.ingredient_id references ingredients.id');
SELECT fk_ok('public', 'ingredient_stock_balances', 'ingredient_id', 'public', 'ingredients', 'id', 'ingredient_stock_balances.ingredient_id references ingredients.id');
SELECT fk_ok('public', 'product_stock_balances', 'product_id', 'public', 'products', 'id', 'product_stock_balances.product_id references products.id');
SELECT fk_ok('public', 'ingredient_movements', 'ingredient_id', 'public', 'ingredients', 'id', 'ingredient_movements.ingredient_id references ingredients.id');
SELECT fk_ok('public', 'ingredient_movements', 'performed_by', 'public', 'profiles', 'id', 'ingredient_movements.performed_by references profiles.id');
SELECT fk_ok('public', 'product_movements', 'product_id', 'public', 'products', 'id', 'product_movements.product_id references products.id');
SELECT fk_ok('public', 'product_movements', 'performed_by', 'public', 'profiles', 'id', 'product_movements.performed_by references profiles.id');
SELECT fk_ok('public', 'production_batches', 'product_id', 'public', 'products', 'id', 'production_batches.product_id references products.id');
SELECT fk_ok('public', 'production_consumptions', 'production_batch_id', 'public', 'production_batches', 'id', 'production_consumptions.production_batch_id references production_batches.id');
SELECT fk_ok('public', 'sales', 'sold_by', 'public', 'profiles', 'id', 'sales.sold_by references profiles.id');
SELECT fk_ok('public', 'sale_items', 'sale_id', 'public', 'sales', 'id', 'sale_items.sale_id references sales.id');

-- -----------------------------------------------------------------------------
-- 4. Verify RLS Enabled on All 12 Application Tables (1 assertion)
-- -----------------------------------------------------------------------------

SELECT is(
  (
    SELECT count(*)::integer
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND c.relrowsecurity = true
  ),
  12,
  'All 12 application tables have Row Level Security enabled'
);

-- -----------------------------------------------------------------------------
-- 5. Core Constraint & Integrity Tests Using Isolated Fixtures (19 assertions)
-- -----------------------------------------------------------------------------

INSERT INTO auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES (
  '11111111-1111-4111-8111-111111111101',
  'authenticated',
  'authenticated',
  'test-schema-owner@stockwise.test',
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
);

INSERT INTO public.profiles (id, full_name, role, status)
VALUES ('11111111-1111-4111-8111-111111111101', 'Test Schema Owner', 'owner', 'active');

SELECT throws_ok(
  $$
    INSERT INTO public.profiles (id, full_name, role, status)
    VALUES ('11111111-1111-4111-8111-111111111102', 'Invalid Role User', 'superadmin', 'active');
  $$,
  '22P02',
  NULL,
  'Invalid role identifier is rejected by user_role enum'
);

INSERT INTO public.ingredients (id, code, name, base_unit, min_stock_threshold)
VALUES ('22222222-2222-4222-8222-222222222201', 'TST-ING-01', 'Test Flour', 'g', 100.000);

INSERT INTO public.products (id, code, name, selling_price, min_stock_threshold)
VALUES ('33333333-3333-4333-8333-333333333301', 'TST-PRD-01', 'Test Bread', 15000.00, 5);

SELECT is(
  (SELECT quantity_on_hand FROM public.ingredient_stock_balances WHERE ingredient_id = '22222222-2222-4222-8222-222222222201'),
  0.000::numeric(14, 3),
  'Ingredient creation auto-initializes zero quantity balance'
);

SELECT is(
  (SELECT quantity_on_hand FROM public.product_stock_balances WHERE product_id = '33333333-3333-4333-8333-333333333301'),
  0,
  'Product creation auto-initializes zero quantity balance'
);

SELECT throws_ok(
  $$
    INSERT INTO public.ingredients (code, name, base_unit)
    VALUES ('TST-ING-01', 'Duplicate Flour', 'g');
  $$,
  '23505',
  NULL,
  'Duplicate ingredient code is rejected'
);

SELECT throws_ok(
  $$
    INSERT INTO public.products (code, name, selling_price)
    VALUES ('TST-PRD-01', 'Duplicate Bread', 16000.00);
  $$,
  '23505',
  NULL,
  'Duplicate product code is rejected'
);

INSERT INTO public.recipe_items (product_id, ingredient_id, quantity_required)
VALUES ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201', 100.000);

SELECT throws_ok(
  $$
    INSERT INTO public.recipe_items (product_id, ingredient_id, quantity_required)
    VALUES ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201', 50.000);
  $$,
  '23505',
  NULL,
  'Duplicate recipe (product_id, ingredient_id) combination is rejected'
);

INSERT INTO public.ingredients (id, code, name, base_unit)
VALUES ('22222222-2222-4222-8222-222222222202', 'TST-ING-02', 'Test Sugar', 'g');

SELECT throws_ok(
  $$
    INSERT INTO public.recipe_items (product_id, ingredient_id, quantity_required)
    VALUES ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222202', 0);
  $$,
  '23514',
  NULL,
  'Zero recipe quantity_required is rejected'
);

SELECT throws_ok(
  $$
    INSERT INTO public.recipe_items (product_id, ingredient_id, quantity_required)
    VALUES ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222202', -5.000);
  $$,
  '23514',
  NULL,
  'Negative recipe quantity_required is rejected'
);

SELECT throws_ok(
  $$
    UPDATE public.ingredient_stock_balances
    SET quantity_on_hand = -1.000
    WHERE ingredient_id = '22222222-2222-4222-8222-222222222201';
  $$,
  '23514',
  NULL,
  'Negative ingredient stock quantity is rejected'
);

SELECT throws_ok(
  $$
    UPDATE public.product_stock_balances
    SET quantity_on_hand = -1
    WHERE product_id = '33333333-3333-4333-8333-333333333301';
  $$,
  '23514',
  NULL,
  'Negative product stock quantity is rejected'
);

SELECT throws_ok(
  $$
    UPDATE public.ingredient_stock_balances
    SET quantity_on_hand = 10.000, total_value = -100.00
    WHERE ingredient_id = '22222222-2222-4222-8222-222222222201';
  $$,
  '23514',
  NULL,
  'Negative ingredient inventory value is rejected'
);

SELECT throws_ok(
  $$
    UPDATE public.product_stock_balances
    SET quantity_on_hand = 10, total_value = -100.00
    WHERE product_id = '33333333-3333-4333-8333-333333333301';
  $$,
  '23514',
  NULL,
  'Negative product inventory value is rejected'
);

SELECT throws_ok(
  $$
    UPDATE public.ingredient_stock_balances
    SET quantity_on_hand = 0.000, total_value = 50.00
    WHERE ingredient_id = '22222222-2222-4222-8222-222222222201';
  $$,
  '23514',
  NULL,
  'Zero ingredient stock with non-zero total_value is rejected'
);

SELECT throws_ok(
  $$
    UPDATE public.product_stock_balances
    SET quantity_on_hand = 0, total_value = 50.00
    WHERE product_id = '33333333-3333-4333-8333-333333333301';
  $$,
  '23514',
  NULL,
  'Zero product stock with non-zero total_value is rejected'
);

INSERT INTO public.ingredient_movements (
  id, ingredient_id, movement_type, quantity_change, unit_cost_snapshot,
  value_change, quantity_before, quantity_after, value_before, value_after,
  reference_type, performed_by
) VALUES (
  '44444444-4444-4444-8444-444444444401',
  '22222222-2222-4222-8222-222222222201',
  'stock_in',
  1000.000,
  15.0000,
  15000.00,
  0.000,
  1000.000,
  0.00,
  15000.00,
  'stock_intake',
  '11111111-1111-4111-8111-111111111101'
);

SELECT throws_ok(
  $$
    UPDATE public.ingredient_movements
    SET notes = 'tampered'
    WHERE id = '44444444-4444-4444-8444-444444444401';
  $$,
  '42501',
  NULL,
  'Direct UPDATE on ingredient_movements is blocked by immutability trigger'
);

SELECT throws_ok(
  $$
    DELETE FROM public.ingredient_movements
    WHERE id = '44444444-4444-4444-8444-444444444401';
  $$,
  '42501',
  NULL,
  'Direct DELETE on ingredient_movements is blocked by immutability trigger'
);

INSERT INTO public.production_batches (
  id, reference_code, product_id, quantity_produced,
  total_ingredient_cost, unit_cost_snapshot, produced_by, idempotency_key
) VALUES (
  '55555555-5555-4555-8555-555555555501',
  'PRD-TEST-0001',
  '33333333-3333-4333-8333-333333333301',
  10,
  50000.00,
  5000.0000,
  '11111111-1111-4111-8111-111111111101',
  'idem-prod-test-0001'
);

INSERT INTO public.production_consumptions (
  id, production_batch_id, ingredient_id, consumed_quantity, unit_cost_snapshot, total_cost
) VALUES (
  '55555555-5555-4555-8555-555555555511',
  '55555555-5555-4555-8555-555555555501',
  '22222222-2222-4222-8222-222222222201',
  500.000,
  15.0000,
  7500.00
);

INSERT INTO public.sales (
  id, reference_code, sold_by, total_revenue, total_cogs, idempotency_key
) VALUES (
  '66666666-6666-4666-8666-666666666601',
  'SAL-TEST-0001',
  '11111111-1111-4111-8111-111111111101',
  30000.00,
  10000.00,
  'idem-sale-test-0001'
);

INSERT INTO public.sale_items (
  id, sale_id, product_id, quantity_sold, unit_price_snapshot,
  unit_cost_snapshot, line_revenue, line_cogs
) VALUES (
  '66666666-6666-4666-8666-666666666611',
  '66666666-6666-4666-8666-666666666601',
  '33333333-3333-4333-8333-333333333301',
  2,
  15000.00,
  5000.0000,
  30000.00,
  10000.00
);

INSERT INTO public.product_movements (
  id, product_id, movement_type, quantity_change, unit_cost_snapshot,
  value_change, quantity_before, quantity_after, value_before, value_after,
  reference_type, reference_id, performed_by
) VALUES (
  '44444444-4444-4444-8444-444444444402',
  '33333333-3333-4333-8333-333333333301',
  'production_output',
  10,
  5000.0000,
  50000.00,
  0,
  10,
  0.00,
  50000.00,
  'production_batch',
  '55555555-5555-4555-8555-555555555501',
  '11111111-1111-4111-8111-111111111101'
);

-- Blocked by immutability trigger (Migration 4) before FK restrict
SELECT throws_ok(
  $$
    DELETE FROM public.production_batches
    WHERE id = '55555555-5555-4555-8555-555555555501';
  $$,
  '42501',
  NULL,
  'Historical production_batches deletion is blocked by immutability trigger'
);

SELECT throws_ok(
  $$
    DELETE FROM public.sales
    WHERE id = '66666666-6666-4666-8666-666666666601';
  $$,
  '42501',
  NULL,
  'Historical sales deletion is blocked by immutability trigger'
);

SELECT throws_ok(
  $$
    DELETE FROM public.products
    WHERE id = '33333333-3333-4333-8333-333333333301';
  $$,
  '23503',
  NULL,
  'Product referenced by historical records cannot be deleted'
);

-- -----------------------------------------------------------------------------
-- 6. Historical Record Immutability & Master-Data Delete Protection (10 assertions)
-- -----------------------------------------------------------------------------

SELECT throws_ok(
  $$
    DELETE FROM public.ingredients
    WHERE id = '22222222-2222-4222-8222-222222222201';
  $$,
  '23503',
  NULL,
  'Ingredient referenced by historical records cannot be deleted'
);

SELECT throws_ok(
  $$
    DELETE FROM public.profiles
    WHERE id = '11111111-1111-4111-8111-111111111101';
  $$,
  '23503',
  NULL,
  'Profile referenced by historical records cannot be deleted'
);

SELECT throws_ok(
  $$
    UPDATE public.production_batches
    SET notes = 'tampered'
    WHERE id = '55555555-5555-4555-8555-555555555501';
  $$,
  '42501',
  NULL,
  'Direct UPDATE on production_batches is blocked by immutability trigger'
);

SELECT throws_ok(
  $$
    UPDATE public.production_consumptions
    SET total_cost = 0
    WHERE id = '55555555-5555-4555-8555-555555555511';
  $$,
  '42501',
  NULL,
  'Direct UPDATE on production_consumptions is blocked by immutability trigger'
);

SELECT throws_ok(
  $$
    DELETE FROM public.production_consumptions
    WHERE id = '55555555-5555-4555-8555-555555555511';
  $$,
  '42501',
  NULL,
  'Direct DELETE on production_consumptions is blocked by immutability trigger'
);

SELECT throws_ok(
  $$
    UPDATE public.sales
    SET total_revenue = 0
    WHERE id = '66666666-6666-4666-8666-666666666601';
  $$,
  '42501',
  NULL,
  'Direct UPDATE on sales is blocked by immutability trigger'
);

SELECT throws_ok(
  $$
    UPDATE public.sale_items
    SET line_cogs = 0
    WHERE id = '66666666-6666-4666-8666-666666666611';
  $$,
  '42501',
  NULL,
  'Direct UPDATE on sale_items is blocked by immutability trigger'
);

SELECT throws_ok(
  $$
    DELETE FROM public.sale_items
    WHERE id = '66666666-6666-4666-8666-666666666611';
  $$,
  '42501',
  NULL,
  'Direct DELETE on sale_items is blocked by immutability trigger'
);

SELECT throws_ok(
  $$
    UPDATE public.product_movements
    SET notes = 'tampered'
    WHERE id = '44444444-4444-4444-8444-444444444402';
  $$,
  '42501',
  NULL,
  'Direct UPDATE on product_movements is blocked by immutability trigger'
);

SELECT throws_ok(
  $$
    DELETE FROM public.product_movements
    WHERE id = '44444444-4444-4444-8444-444444444402';
  $$,
  '42501',
  NULL,
  'Direct DELETE on product_movements is blocked by immutability trigger'
);

-- -----------------------------------------------------------------------------
-- 7. Ingredient Canonical base_unit Protection (6 assertions)
-- -----------------------------------------------------------------------------

-- Create 5 isolated ingredients to test each dependency vector individually
INSERT INTO public.ingredients (id, code, name, base_unit)
VALUES
  ('22222222-2222-4222-8222-222222222210', 'TST-UNIT-FREE', 'Unused Ingredient', 'g'),
  ('22222222-2222-4222-8222-222222222211', 'TST-UNIT-REC', 'Recipe Used Ingredient', 'g'),
  ('22222222-2222-4222-8222-222222222212', 'TST-UNIT-STK', 'Stocked Ingredient', 'g'),
  ('22222222-2222-4222-8222-222222222213', 'TST-UNIT-MOV', 'Moved Ingredient', 'g'),
  ('22222222-2222-4222-8222-222222222214', 'TST-UNIT-PRD', 'Consumed Ingredient', 'g');

-- Positive test: unused ingredient CAN safely change base_unit
SELECT lives_ok(
  $$
    UPDATE public.ingredients
    SET base_unit = 'ml'
    WHERE id = '22222222-2222-4222-8222-222222222210';
  $$,
  'Unused ingredient allows safe base_unit correction'
);

-- Attach each dependency type separately
INSERT INTO public.recipe_items (product_id, ingredient_id, quantity_required)
VALUES ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222211', 25.000);

UPDATE public.ingredient_stock_balances
SET quantity_on_hand = 100.000, total_value = 1500.00
WHERE ingredient_id = '22222222-2222-4222-8222-222222222212';

INSERT INTO public.ingredient_movements (
  ingredient_id, movement_type, quantity_change, unit_cost_snapshot,
  value_change, quantity_before, quantity_after, value_before, value_after,
  reference_type, performed_by
) VALUES (
  '22222222-2222-4222-8222-222222222213',
  'stock_in',
  10.000,
  10.0000,
  100.00,
  0.000,
  10.000,
  0.00,
  100.00,
  'stock_intake',
  '11111111-1111-4111-8111-111111111101'
);

INSERT INTO public.production_consumptions (
  production_batch_id, ingredient_id, consumed_quantity, unit_cost_snapshot, total_cost
) VALUES (
  '55555555-5555-4555-8555-555555555501',
  '22222222-2222-4222-8222-222222222214',
  10.000,
  10.0000,
  100.00
);

SELECT throws_ok(
  $$
    UPDATE public.ingredients
    SET base_unit = 'ml'
    WHERE id = '22222222-2222-4222-8222-222222222211';
  $$,
  '23000',
  NULL,
  'base_unit change rejected when ingredient has recipe dependency'
);

SELECT throws_ok(
  $$
    UPDATE public.ingredients
    SET base_unit = 'ml'
    WHERE id = '22222222-2222-4222-8222-222222222212';
  $$,
  '23000',
  NULL,
  'base_unit change rejected when ingredient has non-zero stock balance'
);

SELECT throws_ok(
  $$
    UPDATE public.ingredients
    SET base_unit = 'ml'
    WHERE id = '22222222-2222-4222-8222-222222222213';
  $$,
  '23000',
  NULL,
  'base_unit change rejected when ingredient has movement history'
);

SELECT throws_ok(
  $$
    UPDATE public.ingredients
    SET base_unit = 'ml'
    WHERE id = '22222222-2222-4222-8222-222222222214';
  $$,
  '23000',
  NULL,
  'base_unit change rejected when ingredient has production consumption history'
);

SELECT lives_ok(
  $$
    UPDATE public.ingredients
    SET name = 'Recipe Used Ingredient (Renamed)'
    WHERE id = '22222222-2222-4222-8222-222222222211';
  $$,
  'Non-base_unit metadata update remains allowed on used ingredient'
);

-- -----------------------------------------------------------------------------
-- 8. Explicit Finite Numeric Constraints Reject NaN / Infinity (14 assertions)
-- -----------------------------------------------------------------------------

SELECT throws_ok(
  $$
    INSERT INTO public.ingredients (code, name, base_unit, min_stock_threshold)
    VALUES ('TST-NAN-01', 'NaN Ingredient', 'g', 'NaN'::numeric);
  $$,
  '23514',
  NULL,
  'ingredients.min_stock_threshold rejects NaN'
);

SELECT throws_ok(
  $$
    INSERT INTO public.ingredients (code, name, base_unit, min_stock_threshold)
    VALUES ('TST-INF-01', 'Inf Ingredient', 'g', 'Infinity'::numeric);
  $$,
  '22003',
  NULL,
  'ingredients.min_stock_threshold rejects Infinity (numeric field overflow)'
);

SELECT throws_ok(
  $$
    INSERT INTO public.products (code, name, selling_price)
    VALUES ('TST-NAN-PRD', 'NaN Product', 'NaN'::numeric);
  $$,
  '23514',
  NULL,
  'products.selling_price rejects NaN'
);

SELECT throws_ok(
  $$
    INSERT INTO public.products (code, name, selling_price)
    VALUES ('TST-INF-PRD', 'Inf Product', 'Infinity'::numeric);
  $$,
  '22003',
  NULL,
  'products.selling_price rejects Infinity (numeric field overflow)'
);

SELECT throws_ok(
  $$
    INSERT INTO public.recipe_items (product_id, ingredient_id, quantity_required)
    VALUES ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222202', 'NaN'::numeric);
  $$,
  '23514',
  NULL,
  'recipe_items.quantity_required rejects NaN'
);

SELECT throws_ok(
  $$
    INSERT INTO public.recipe_items (product_id, ingredient_id, quantity_required)
    VALUES ('33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222202', 'Infinity'::numeric);
  $$,
  '22003',
  NULL,
  'recipe_items.quantity_required rejects Infinity (numeric field overflow)'
);

SELECT throws_ok(
  $$
    UPDATE public.ingredient_stock_balances
    SET quantity_on_hand = 'NaN'::numeric
    WHERE ingredient_id = '22222222-2222-4222-8222-222222222201';
  $$,
  '23514',
  NULL,
  'ingredient_stock_balances.quantity_on_hand rejects NaN'
);

SELECT throws_ok(
  $$
    UPDATE public.ingredient_stock_balances
    SET quantity_on_hand = 10.000, total_value = 'Infinity'::numeric
    WHERE ingredient_id = '22222222-2222-4222-8222-222222222201';
  $$,
  '22003',
  NULL,
  'ingredient_stock_balances.total_value rejects Infinity (numeric field overflow)'
);

SELECT throws_ok(
  $$
    UPDATE public.product_stock_balances
    SET quantity_on_hand = 5, total_value = 'NaN'::numeric
    WHERE product_id = '33333333-3333-4333-8333-333333333301';
  $$,
  '23514',
  NULL,
  'product_stock_balances.total_value rejects NaN'
);

SELECT throws_ok(
  $$
    INSERT INTO public.ingredient_movements (
      ingredient_id, movement_type, quantity_change, unit_cost_snapshot,
      value_change, quantity_before, quantity_after, value_before, value_after,
      reference_type, performed_by
    ) VALUES (
      '22222222-2222-4222-8222-222222222201', 'stock_in', 10.000, 'NaN'::numeric,
      100.00, 0.000, 10.000, 0.00, 100.00, 'stock_intake',
      '11111111-1111-4111-8111-111111111101'
    );
  $$,
  '23514',
  NULL,
  'ingredient_movements.unit_cost_snapshot rejects NaN'
);

SELECT throws_ok(
  $$
    INSERT INTO public.product_movements (
      product_id, movement_type, quantity_change, unit_cost_snapshot,
      value_change, quantity_before, quantity_after, value_before, value_after,
      reference_type, performed_by
    ) VALUES (
      '33333333-3333-4333-8333-333333333301', 'adjustment_in', 1, 'Infinity'::numeric,
      100.00, 0, 1, 0.00, 100.00, 'manual_adjustment',
      '11111111-1111-4111-8111-111111111101'
    );
  $$,
  '22003',
  NULL,
  'product_movements.unit_cost_snapshot rejects Infinity (numeric field overflow)'
);

SELECT throws_ok(
  $$
    INSERT INTO public.production_batches (
      reference_code, product_id, quantity_produced,
      total_ingredient_cost, unit_cost_snapshot, produced_by, idempotency_key
    ) VALUES (
      'PRD-NAN-0001', '33333333-3333-4333-8333-333333333301', 1,
      'NaN'::numeric, 1000.0000, '11111111-1111-4111-8111-111111111101', 'idem-prod-nan-0001'
    );
  $$,
  '23514',
  NULL,
  'production_batches.total_ingredient_cost rejects NaN'
);

SELECT throws_ok(
  $$
    INSERT INTO public.sales (
      reference_code, sold_by, total_revenue, total_cogs, idempotency_key
    ) VALUES (
      'SAL-NAN-0001', '11111111-1111-4111-8111-111111111101',
      'NaN'::numeric, 1000.00, 'idem-sale-nan-0001'
    );
  $$,
  '23514',
  NULL,
  'sales.total_revenue rejects NaN'
);

INSERT INTO public.sales (
  id, reference_code, sold_by, total_revenue, total_cogs, idempotency_key
) VALUES (
  '66666666-6666-4666-8666-666666666602',
  'SAL-TEST-0002',
  '11111111-1111-4111-8111-111111111101',
  15000.00,
  5000.00,
  'idem-sale-test-0002'
);

SELECT throws_ok(
  $$
    INSERT INTO public.sale_items (
      sale_id, product_id, quantity_sold, unit_price_snapshot,
      unit_cost_snapshot, line_revenue, line_cogs
    ) VALUES (
      '66666666-6666-4666-8666-666666666602', '33333333-3333-4333-8333-333333333301',
      1, 15000.00, 5000.0000, 15000.00, 'Infinity'::numeric
    );
  $$,
  '22003',
  NULL,
  'sale_items.line_cogs rejects Infinity (numeric field overflow)'
);

-- -----------------------------------------------------------------------------
-- 9. NULL-Safe Movement Reference Matrix (10 assertions)
-- -----------------------------------------------------------------------------

SELECT throws_ok(
  $$
    INSERT INTO public.ingredient_movements (
      ingredient_id, movement_type, quantity_change, unit_cost_snapshot,
      value_change, quantity_before, quantity_after, value_before, value_after,
      reference_type, reference_id, performed_by
    ) VALUES (
      '22222222-2222-4222-8222-222222222201', 'stock_in', 10.000, 10.0000,
      100.00, 0.000, 10.000, 0.00, 100.00, 'production_batch',
      '55555555-5555-4555-8555-555555555501', '11111111-1111-4111-8111-111111111101'
    );
  $$,
  '23514',
  NULL,
  'ingredient_movements rejects stock_in with reference_type=production_batch'
);

SELECT throws_ok(
  $$
    INSERT INTO public.ingredient_movements (
      ingredient_id, movement_type, quantity_change, unit_cost_snapshot,
      value_change, quantity_before, quantity_after, value_before, value_after,
      reference_type, performed_by
    ) VALUES (
      '22222222-2222-4222-8222-222222222201', 'adjustment_out', -10.000, 10.0000,
      -100.00, 20.000, 10.000, 200.00, 100.00, 'stock_intake',
      '11111111-1111-4111-8111-111111111101'
    );
  $$,
  '23514',
  NULL,
  'ingredient_movements rejects adjustment_out with reference_type=stock_intake'
);

SELECT throws_ok(
  $$
    INSERT INTO public.ingredient_movements (
      ingredient_id, movement_type, quantity_change, unit_cost_snapshot,
      value_change, quantity_before, quantity_after, value_before, value_after,
      reference_type, reference_id, performed_by
    ) VALUES (
      '22222222-2222-4222-8222-222222222201', 'production_consumption', -10.000, 10.0000,
      -100.00, 20.000, 10.000, 200.00, 100.00, 'production_batch', NULL,
      '11111111-1111-4111-8111-111111111101'
    );
  $$,
  '23514',
  NULL,
  'ingredient_movements rejects production_consumption with NULL reference_id'
);

SELECT throws_ok(
  $$
    INSERT INTO public.ingredient_movements (
      ingredient_id, movement_type, quantity_change, unit_cost_snapshot,
      value_change, quantity_before, quantity_after, value_before, value_after,
      reference_type, reference_id, performed_by
    ) VALUES (
      '22222222-2222-4222-8222-222222222201', 'production_consumption', -10.000, 10.0000,
      -100.00, 20.000, 10.000, 200.00, 100.00, NULL, NULL,
      '11111111-1111-4111-8111-111111111101'
    );
  $$,
  '23514',
  NULL,
  'ingredient_movements rejects production_consumption with NULL reference_type and reference_id'
);

SELECT lives_ok(
  $$
    INSERT INTO public.ingredient_movements (
      ingredient_id, movement_type, quantity_change, unit_cost_snapshot,
      value_change, quantity_before, quantity_after, value_before, value_after,
      reference_type, reference_id, performed_by, notes
    ) VALUES (
      '22222222-2222-4222-8222-222222222201', 'adjustment_in', 5.000, 10.0000,
      50.00, 10.000, 15.000, 100.00, 150.00, 'manual_adjustment', NULL,
      '11111111-1111-4111-8111-111111111101', 'Stock count reconciliation'
    );
  $$,
  'ingredient_movements supports adjustment_in with manual_adjustment and NULL reference_id'
);

SELECT throws_ok(
  $$
    INSERT INTO public.product_movements (
      product_id, movement_type, quantity_change, unit_cost_snapshot,
      value_change, quantity_before, quantity_after, value_before, value_after,
      reference_type, reference_id, performed_by
    ) VALUES (
      '33333333-3333-4333-8333-333333333301', 'production_output', 2, 5000.0000,
      10000.00, 0, 2, 0.00, 10000.00, 'sale',
      '66666666-6666-4666-8666-666666666601', '11111111-1111-4111-8111-111111111101'
    );
  $$,
  '23514',
  NULL,
  'product_movements rejects production_output with reference_type=sale'
);

SELECT throws_ok(
  $$
    INSERT INTO public.product_movements (
      product_id, movement_type, quantity_change, unit_cost_snapshot,
      value_change, quantity_before, quantity_after, value_before, value_after,
      reference_type, reference_id, performed_by
    ) VALUES (
      '33333333-3333-4333-8333-333333333301', 'sale_deduction', -2, 5000.0000,
      -10000.00, 5, 3, 25000.00, 15000.00, 'production_batch',
      '55555555-5555-4555-8555-555555555501', '11111111-1111-4111-8111-111111111101'
    );
  $$,
  '23514',
  NULL,
  'product_movements rejects sale_deduction with reference_type=production_batch'
);

SELECT throws_ok(
  $$
    INSERT INTO public.product_movements (
      product_id, movement_type, quantity_change, unit_cost_snapshot,
      value_change, quantity_before, quantity_after, value_before, value_after,
      reference_type, reference_id, performed_by
    ) VALUES (
      '33333333-3333-4333-8333-333333333301', 'sale_deduction', -2, 5000.0000,
      -10000.00, 5, 3, 25000.00, 15000.00, 'sale', NULL,
      '11111111-1111-4111-8111-111111111101'
    );
  $$,
  '23514',
  NULL,
  'product_movements rejects sale_deduction with NULL reference_id'
);

SELECT throws_ok(
  $$
    INSERT INTO public.product_movements (
      product_id, movement_type, quantity_change, unit_cost_snapshot,
      value_change, quantity_before, quantity_after, value_before, value_after,
      reference_type, reference_id, performed_by
    ) VALUES (
      '33333333-3333-4333-8333-333333333301', 'adjustment_out', -1, 5000.0000,
      -5000.00, 5, 4, 25000.00, 20000.00, 'sale',
      '66666666-6666-4666-8666-666666666601', '11111111-1111-4111-8111-111111111101'
    );
  $$,
  '23514',
  NULL,
  'product_movements rejects adjustment_out with reference_type=sale'
);

SELECT lives_ok(
  $$
    INSERT INTO public.product_movements (
      product_id, movement_type, quantity_change, unit_cost_snapshot,
      value_change, quantity_before, quantity_after, value_before, value_after,
      reference_type, reference_id, performed_by, notes
    ) VALUES (
      '33333333-3333-4333-8333-333333333301', 'adjustment_in', 1, 5000.0000,
      5000.00, 2, 3, 10000.00, 15000.00, 'manual_adjustment', NULL,
      '11111111-1111-4111-8111-111111111101', 'Manual finished stock count surplus'
    );
  $$,
  'product_movements supports adjustment_in with manual_adjustment and NULL reference_id'
);

SELECT * FROM finish();

ROLLBACK;
