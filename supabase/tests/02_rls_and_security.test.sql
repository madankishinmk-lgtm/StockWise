-- =============================================================================
-- StockWise Phase 2A — Database Test Suite 2: RLS, Grants & Financial Isolation
-- =============================================================================
-- Executed via: npx supabase test db
-- Runs inside a transaction that rolls back cleanly after assertions complete.
-- Simulates anon, orphan authenticated user, inactive user, cashier,
-- production_staff, owner, and hardened service_role sessions.
-- =============================================================================

BEGIN;

SELECT plan(90);

-- -----------------------------------------------------------------------------
-- Test Fixture Setup (Executed as superuser/postgres before switching roles)
-- -----------------------------------------------------------------------------

INSERT INTO auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'authenticated', 'authenticated', 'owner@stockwise.test', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'authenticated', 'authenticated', 'prod@stockwise.test', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'authenticated', 'authenticated', 'cashier1@stockwise.test', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', 'authenticated', 'authenticated', 'cashier2@stockwise.test', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', 'authenticated', 'authenticated', 'inactive@stockwise.test', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6', 'authenticated', 'authenticated', 'noprofile@stockwise.test', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now());

-- Intentionally omit a profile row for aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6
INSERT INTO public.profiles (id, full_name, role, status)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'Owner User', 'owner', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'Production User', 'production_staff', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'Cashier One', 'cashier', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', 'Cashier Two', 'cashier', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5', 'Inactive Former Owner', 'owner', 'inactive');

INSERT INTO public.ingredients (id, code, name, base_unit, min_stock_threshold, is_active)
VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 'SEC-ING-01', 'Security Test Flour', 'g', 500.000, true);

INSERT INTO public.products (id, code, name, selling_price, min_stock_threshold, is_active)
VALUES
  ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'SEC-PRD-ACT', 'Active Croissant', 25000.00, 5, true),
  ('cccccccc-cccc-4ccc-8ccc-ccccccccccc2', 'SEC-PRD-INA', 'Inactive Croissant', 25000.00, 5, false);

INSERT INTO public.recipe_items (product_id, ingredient_id, quantity_required)
VALUES ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', 100.000);

UPDATE public.ingredient_stock_balances
SET quantity_on_hand = 2000.000, total_value = 30000.00
WHERE ingredient_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';

UPDATE public.product_stock_balances
SET quantity_on_hand = 12, total_value = 96000.00
WHERE product_id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';

UPDATE public.product_stock_balances
SET quantity_on_hand = 4, total_value = 32000.00
WHERE product_id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';

INSERT INTO public.production_batches (
  id, reference_code, product_id, quantity_produced,
  total_ingredient_cost, unit_cost_snapshot, produced_by, idempotency_key
) VALUES (
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
  'PRD-SEC-0001',
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  12,
  96000.00,
  8000.0000,
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
  'idem-sec-prod-0001'
);

INSERT INTO public.production_consumptions (
  production_batch_id, ingredient_id, consumed_quantity, unit_cost_snapshot, total_cost
) VALUES (
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  1200.000,
  15.0000,
  18000.00
);

INSERT INTO public.ingredient_movements (
  ingredient_id, movement_type, quantity_change, unit_cost_snapshot,
  value_change, quantity_before, quantity_after, value_before, value_after,
  reference_type, reference_id, performed_by
) VALUES (
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  'production_consumption',
  -1200.000,
  15.0000,
  -18000.00,
  3200.000,
  2000.000,
  48000.00,
  30000.00,
  'production_batch',
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'
);

INSERT INTO public.product_movements (
  product_id, movement_type, quantity_change, unit_cost_snapshot,
  value_change, quantity_before, quantity_after, value_before, value_after,
  reference_type, reference_id, performed_by
) VALUES (
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
  'production_output',
  12,
  8000.0000,
  96000.00,
  0,
  12,
  0.00,
  96000.00,
  'production_batch',
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'
);

INSERT INTO public.sales (
  id, reference_code, sold_by, total_revenue, total_cogs, idempotency_key
) VALUES
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'SAL-SEC-0001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 50000.00, 16000.00, 'idem-sec-sale-0001'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', 'SAL-SEC-0002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4', 75000.00, 24000.00, 'idem-sec-sale-0002');

INSERT INTO public.sale_items (
  sale_id, product_id, quantity_sold, unit_price_snapshot,
  unit_cost_snapshot, line_revenue, line_cogs
) VALUES
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 2, 25000.00, 8000.0000, 50000.00, 16000.00),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 3, 25000.00, 8000.0000, 75000.00, 24000.00);

-- -----------------------------------------------------------------------------
-- 1. Anonymous Role Denied All 12 Tables, All 8 Views & Owner RPCs (21 assertions)
-- -----------------------------------------------------------------------------

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{}', true);

SELECT throws_ok($$ SELECT count(*) FROM public.profiles; $$, '42501', NULL, 'anon is denied SELECT on profiles');
SELECT throws_ok($$ SELECT count(*) FROM public.ingredients; $$, '42501', NULL, 'anon is denied SELECT on ingredients');
SELECT throws_ok($$ SELECT count(*) FROM public.products; $$, '42501', NULL, 'anon is denied SELECT on products');
SELECT throws_ok($$ SELECT count(*) FROM public.recipe_items; $$, '42501', NULL, 'anon is denied SELECT on recipe_items');
SELECT throws_ok($$ SELECT count(*) FROM public.ingredient_stock_balances; $$, '42501', NULL, 'anon is denied SELECT on ingredient_stock_balances');
SELECT throws_ok($$ SELECT count(*) FROM public.product_stock_balances; $$, '42501', NULL, 'anon is denied SELECT on product_stock_balances');
SELECT throws_ok($$ SELECT count(*) FROM public.ingredient_movements; $$, '42501', NULL, 'anon is denied SELECT on ingredient_movements');
SELECT throws_ok($$ SELECT count(*) FROM public.product_movements; $$, '42501', NULL, 'anon is denied SELECT on product_movements');
SELECT throws_ok($$ SELECT count(*) FROM public.production_batches; $$, '42501', NULL, 'anon is denied SELECT on production_batches');
SELECT throws_ok($$ SELECT count(*) FROM public.production_consumptions; $$, '42501', NULL, 'anon is denied SELECT on production_consumptions');
SELECT throws_ok($$ SELECT count(*) FROM public.sales; $$, '42501', NULL, 'anon is denied SELECT on sales');
SELECT throws_ok($$ SELECT count(*) FROM public.sale_items; $$, '42501', NULL, 'anon is denied SELECT on sale_items');

SELECT throws_ok($$ SELECT count(*) FROM public.v_ingredient_stock_quantities; $$, '42501', NULL, 'anon is denied SELECT on v_ingredient_stock_quantities');
SELECT throws_ok($$ SELECT count(*) FROM public.v_product_stock_quantities; $$, '42501', NULL, 'anon is denied SELECT on v_product_stock_quantities');
SELECT throws_ok($$ SELECT count(*) FROM public.v_ingredient_movements_operational; $$, '42501', NULL, 'anon is denied SELECT on v_ingredient_movements_operational');
SELECT throws_ok($$ SELECT count(*) FROM public.v_product_movements_operational; $$, '42501', NULL, 'anon is denied SELECT on v_product_movements_operational');
SELECT throws_ok($$ SELECT count(*) FROM public.v_production_batches_operational; $$, '42501', NULL, 'anon is denied SELECT on v_production_batches_operational');
SELECT throws_ok($$ SELECT count(*) FROM public.v_production_consumptions_operational; $$, '42501', NULL, 'anon is denied SELECT on v_production_consumptions_operational');
SELECT throws_ok($$ SELECT count(*) FROM public.v_sales_operational; $$, '42501', NULL, 'anon is denied SELECT on v_sales_operational');
SELECT throws_ok($$ SELECT count(*) FROM public.v_sale_items_operational; $$, '42501', NULL, 'anon is denied SELECT on v_sale_items_operational');

SELECT throws_ok($$ SELECT * FROM public.get_owner_sales(); $$, '42501', NULL, 'anon is denied EXECUTE on get_owner_sales()');

-- -----------------------------------------------------------------------------
-- 2. Authenticated User Without Profile Denied All Data (8 assertions)
-- -----------------------------------------------------------------------------

SET LOCAL ROLE authenticated;
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6","role":"authenticated"}',
  true
);

SELECT is((SELECT count(*)::integer FROM public.profiles), 0, 'Authenticated user without profile sees 0 rows in profiles');
SELECT is((SELECT count(*)::integer FROM public.ingredients), 0, 'Authenticated user without profile sees 0 rows in ingredients');
SELECT is((SELECT count(*)::integer FROM public.products), 0, 'Authenticated user without profile sees 0 rows in products');
SELECT is((SELECT count(*)::integer FROM public.v_product_stock_quantities), 0, 'Authenticated user without profile sees 0 rows in v_product_stock_quantities');
SELECT is((SELECT count(*)::integer FROM public.v_sales_operational), 0, 'Authenticated user without profile sees 0 rows in v_sales_operational');
SELECT is((SELECT count(*)::integer FROM public.v_production_batches_operational), 0, 'Authenticated user without profile sees 0 rows in v_production_batches_operational');

SELECT throws_ok(
  $$ SELECT * FROM public.get_owner_sales(); $$,
  '42501',
  NULL,
  'Authenticated user without profile is denied get_owner_sales()'
);

SELECT throws_ok(
  $$
    INSERT INTO public.profiles (id, full_name, role, status)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa6', 'Self Provisioned Owner', 'owner', 'active');
  $$,
  '42501',
  NULL,
  'Authenticated user without profile cannot self-register a profile'
);

-- -----------------------------------------------------------------------------
-- 3. Inactive User Denied All Protected Data (7 assertions)
-- -----------------------------------------------------------------------------

SELECT set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5","role":"authenticated"}',
  true
);

SELECT is((SELECT count(*)::integer FROM public.profiles), 0, 'Inactive user sees 0 rows in profiles');
SELECT is((SELECT count(*)::integer FROM public.ingredients), 0, 'Inactive user sees 0 rows in ingredients');
SELECT is((SELECT count(*)::integer FROM public.products), 0, 'Inactive user sees 0 rows in products');
SELECT is((SELECT count(*)::integer FROM public.v_sales_operational), 0, 'Inactive user sees 0 rows in v_sales_operational');
SELECT is((SELECT count(*)::integer FROM public.v_product_stock_quantities), 0, 'Inactive user sees 0 rows in v_product_stock_quantities');

SELECT throws_ok(
  $$ SELECT * FROM public.get_owner_sales(); $$,
  '42501',
  NULL,
  'Inactive owner is denied access to get_owner_sales()'
);

SELECT throws_ok(
  $$ SELECT * FROM public.get_owner_ingredient_stock_balances(); $$,
  '42501',
  NULL,
  'Inactive owner is denied access to get_owner_ingredient_stock_balances()'
);

-- -----------------------------------------------------------------------------
-- 4. Cashier Role Isolation, Escalation Prevention & Financial Protection (19 assertions)
-- -----------------------------------------------------------------------------

SELECT set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3","role":"authenticated"}',
  true
);

SELECT is(
  (SELECT count(*)::integer FROM public.products WHERE code IN ('SEC-PRD-ACT', 'SEC-PRD-INA')),
  1,
  'Cashier sees active products only (inactive hidden)'
);

SELECT is(
  (SELECT quantity_on_hand FROM public.v_product_stock_quantities WHERE product_id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1'),
  12,
  'Cashier can read available stock quantity for active products'
);

SELECT is(
  (SELECT count(*)::integer FROM public.v_product_stock_quantities WHERE product_id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2'),
  0,
  'Cashier cannot read stock quantity for inactive products'
);

SELECT is(
  (SELECT count(*)::integer FROM public.v_sales_operational WHERE reference_code IN ('SAL-SEC-0001', 'SAL-SEC-0002')),
  1,
  'Cashier sees only their own sales transactions'
);

SELECT is((SELECT count(*)::integer FROM public.ingredients), 0, 'Cashier sees 0 rows in ingredients');
SELECT is((SELECT count(*)::integer FROM public.recipe_items), 0, 'Cashier sees 0 rows in recipe_items');
SELECT is((SELECT count(*)::integer FROM public.v_production_batches_operational), 0, 'Cashier sees 0 rows in production batches');

SELECT throws_ok($$ SELECT total_cogs FROM public.sales; $$, '42501', NULL, 'Cashier is denied column access to sales.total_cogs');
SELECT throws_ok($$ SELECT unit_cost_snapshot, line_cogs FROM public.sale_items; $$, '42501', NULL, 'Cashier is denied column access to sale_items cost/COGS columns');
SELECT throws_ok($$ SELECT total_value FROM public.product_stock_balances; $$, '42501', NULL, 'Cashier is denied column access to product_stock_balances.total_value');
SELECT throws_ok($$ SELECT * FROM public.get_owner_sales(); $$, '42501', NULL, 'Cashier is denied execution of get_owner_sales()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_product_stock_balances(); $$, '42501', NULL, 'Cashier is denied execution of get_owner_product_stock_balances()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_sale_items(); $$, '42501', NULL, 'Cashier is denied execution of get_owner_sale_items()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_ingredient_stock_balances(); $$, '42501', NULL, 'Cashier is denied execution of get_owner_ingredient_stock_balances()');

SELECT throws_ok(
  $$
    UPDATE public.profiles
    SET role = 'owner'
    WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
  $$,
  '42501',
  NULL,
  'Cashier cannot escalate own role to owner'
);

SELECT throws_ok(
  $$
    UPDATE public.profiles
    SET status = 'inactive'
    WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
  $$,
  '42501',
  NULL,
  'Cashier cannot modify own account status'
);

SELECT throws_ok(
  $$
    INSERT INTO public.products (code, name, selling_price)
    VALUES ('CSH-PRD-01', 'Unauthorized Product', 10000.00);
  $$,
  '42501',
  NULL,
  'Cashier cannot insert into products'
);

SELECT throws_ok(
  $$
    UPDATE public.product_stock_balances
    SET quantity_on_hand = 999
    WHERE product_id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
  $$,
  '42501',
  NULL,
  'Cashier cannot directly update product_stock_balances'
);

SELECT throws_ok(
  $$
    INSERT INTO public.sales (reference_code, sold_by, total_revenue, total_cogs, idempotency_key)
    VALUES ('SAL-CSH-BYPASS', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 10000.00, 5000.00, 'idem-csh-bypass-01');
  $$,
  '42501',
  NULL,
  'Cashier cannot directly insert into sales'
);

-- -----------------------------------------------------------------------------
-- 5. Production Staff Isolation & Financial Column Protection (15 assertions)
-- -----------------------------------------------------------------------------

SELECT set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2","role":"authenticated"}',
  true
);

SELECT is((SELECT count(*)::integer FROM public.ingredients WHERE code = 'SEC-ING-01'), 1, 'Production staff can read ingredients');
SELECT is((SELECT quantity_on_hand FROM public.v_ingredient_stock_quantities WHERE ingredient_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'), 2000.000::numeric(14, 3), 'Production staff can read ingredient stock quantities');
SELECT is((SELECT count(*)::integer FROM public.v_production_batches_operational WHERE reference_code = 'PRD-SEC-0001'), 1, 'Production staff can read operational production batches');
SELECT is((SELECT count(*)::integer FROM public.v_sales_operational), 0, 'Production staff sees 0 rows in sales');
SELECT is((SELECT count(*)::integer FROM public.v_sale_items_operational), 0, 'Production staff sees 0 rows in sale_items');

SELECT throws_ok($$ SELECT total_value FROM public.ingredient_stock_balances; $$, '42501', NULL, 'Production staff is denied column access to ingredient_stock_balances.total_value');
SELECT throws_ok($$ SELECT total_ingredient_cost FROM public.production_batches; $$, '42501', NULL, 'Production staff is denied column access to production_batches.total_ingredient_cost');
SELECT throws_ok($$ SELECT * FROM public.get_owner_production_batches(); $$, '42501', NULL, 'Production staff is denied access to get_owner_production_batches()');
SELECT throws_ok($$ SELECT total_value FROM public.product_stock_balances; $$, '42501', NULL, 'Production staff is denied column access to product_stock_balances.total_value');
SELECT throws_ok($$ SELECT unit_cost_snapshot FROM public.ingredient_movements; $$, '42501', NULL, 'Production staff is denied column access to ingredient_movements.unit_cost_snapshot');
SELECT throws_ok($$ SELECT value_change FROM public.product_movements; $$, '42501', NULL, 'Production staff is denied column access to product_movements.value_change');
SELECT throws_ok($$ SELECT total_cost FROM public.production_consumptions; $$, '42501', NULL, 'Production staff is denied column access to production_consumptions.total_cost');
SELECT throws_ok($$ SELECT * FROM public.get_owner_sales(); $$, '42501', NULL, 'Production staff is denied access to get_owner_sales()');

SELECT throws_ok(
  $$
    INSERT INTO public.ingredients (code, name, base_unit)
    VALUES ('PRD-ING-BYPASS', 'Unauthorized Ingredient', 'g');
  $$,
  '42501',
  NULL,
  'Production staff cannot insert into ingredients'
);

SELECT throws_ok(
  $$
    INSERT INTO public.production_batches (
      reference_code, product_id, quantity_produced,
      total_ingredient_cost, unit_cost_snapshot, produced_by, idempotency_key
    ) VALUES (
      'PRD-BYPASS-01', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 5,
      10000.00, 2000.0000, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'idem-prd-bypass-01'
    );
  $$,
  '42501',
  NULL,
  'Production staff cannot directly insert into production_batches'
);

-- -----------------------------------------------------------------------------
-- 6. Active Owner Authorized Financial Access & Write Guards (11 assertions)
-- -----------------------------------------------------------------------------

SELECT set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","role":"authenticated"}',
  true
);

SELECT is(
  (SELECT count(*)::integer FROM public.profiles WHERE id IN (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5'
  )),
  5,
  'Active owner can read all staff profiles without RLS recursion'
);

SELECT is(
  (SELECT total_value FROM public.get_owner_ingredient_stock_balances() WHERE ingredient_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'),
  30000.00::numeric(16, 2),
  'Active owner can access ingredient financial inventory valuation'
);

SELECT is(
  (SELECT total_ingredient_cost FROM public.get_owner_production_batches() WHERE reference_code = 'PRD-SEC-0001'),
  96000.00::numeric(16, 2),
  'Active owner can access production batch cost information'
);

SELECT is(
  (SELECT estimated_gross_profit FROM public.get_owner_sales() WHERE reference_code = 'SAL-SEC-0001'),
  34000.00::numeric(16, 2),
  'Active owner can access sales COGS and estimated gross profit (50000 - 16000 = 34000)'
);

SELECT throws_ok(
  $$
    UPDATE public.ingredient_stock_balances
    SET quantity_on_hand = 9999.000
    WHERE ingredient_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  $$,
  '42501',
  NULL,
  'Direct stock balance UPDATE is denied even for active owner'
);

SELECT throws_ok(
  $$ DELETE FROM public.ingredient_movements; $$,
  '42501',
  NULL,
  'Direct ledger DELETE is denied even for active owner'
);

SELECT throws_ok(
  $$
    INSERT INTO public.sales (reference_code, sold_by, total_revenue, total_cogs, idempotency_key)
    VALUES ('SAL-BYPASS-01', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 10000.00, 5000.00, 'idem-bypass-0001');
  $$,
  '42501',
  NULL,
  'Direct client INSERT into sales is denied (must use future complete_sale RPC)'
);

SELECT throws_ok(
  $$
    UPDATE public.ingredients
    SET base_unit = 'ml'
    WHERE id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  $$,
  '23000',
  NULL,
  'Active owner cannot bypass base_unit lock on ingredient with operational dependencies'
);

SELECT throws_ok(
  $$
    UPDATE public.profiles
    SET status = 'inactive'
    WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  $$,
  '42501',
  NULL,
  'Active owner cannot directly alter own profile status via authenticated API'
);

SELECT throws_ok(
  $$
    UPDATE public.sales
    SET notes = 'tampered'
    WHERE id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';
  $$,
  '42501',
  NULL,
  'Active owner cannot directly UPDATE historical sales'
);

SELECT throws_ok(
  $$
    DELETE FROM public.production_batches
    WHERE id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
  $$,
  '42501',
  NULL,
  'Active owner cannot directly DELETE historical production_batches'
);

-- -----------------------------------------------------------------------------
-- 7. service_role Least-Privilege Hardening (9 assertions)
-- -----------------------------------------------------------------------------

SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{}', true);

SELECT throws_ok($$ TRUNCATE public.sales; $$, '42501', NULL, 'service_role is denied TRUNCATE on sales');
SELECT throws_ok($$ TRUNCATE public.ingredient_movements; $$, '42501', NULL, 'service_role is denied TRUNCATE on ingredient_movements');
SELECT throws_ok($$ TRUNCATE public.profiles; $$, '42501', NULL, 'service_role is denied TRUNCATE on profiles');
SELECT throws_ok($$ UPDATE public.sales SET notes = 'service tampered' WHERE id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'; $$, '42501', NULL, 'service_role is denied UPDATE on historical sales');
SELECT throws_ok($$ DELETE FROM public.sale_items WHERE sale_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'; $$, '42501', NULL, 'service_role is denied DELETE on historical sale_items');
SELECT throws_ok($$ UPDATE public.production_batches SET notes = 'service tampered' WHERE id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'; $$, '42501', NULL, 'service_role is denied UPDATE on historical production_batches');
SELECT throws_ok($$ DELETE FROM public.ingredient_movements; $$, '42501', NULL, 'service_role is denied DELETE on ingredient_movements');
SELECT throws_ok($$ DELETE FROM public.profiles WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5'; $$, '42501', NULL, 'service_role is denied DELETE on profiles (soft-deactivate only)');

SELECT lives_ok(
  $$
    UPDATE public.profiles
    SET status = 'inactive'
    WHERE id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';
  $$,
  'service_role retains legitimate administrative UPDATE on profiles.status for Phase 2B staff management'
);

SELECT * FROM finish();

ROLLBACK;
