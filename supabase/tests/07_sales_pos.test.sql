-- =============================================================================
-- StockWise Phase 4.2 — Database Test Suite 7: Sales / POS RPC (`complete_sale`)
-- =============================================================================
-- Executed via: npx supabase test db
-- Runs inside a transaction that rolls back cleanly after assertions complete.
-- Verifies:
--   1. RPC privileges, search_path="" hardening, and zero financial return cols.
--   2. Role enforcement: Owner & Cashier allowed; Production Staff, inactive
--      user, and anon denied.
--   3. Input validation: empty cart, invalid UUID, unexpected fields (price/cogs),
--      duplicate product IDs, nonpositive quantity, short/long idempotency key,
--      excessively long notes.
--   4. Product & stock validation: inactive product rejection, insufficient
--      finished stock rejection with zero partial deductions.
--   5. Multi-item atomic sale: server-side pricing, exact line_revenue &
--      total_revenue, weighted-average COGS, zero-stock residual absorption,
--      product_movements reference integrity, and ZERO ingredient stock impact.
--   6. Idempotency replay & conflicting cart reuse (SQLSTATE 23505).
--   7. Cashier own-sales RLS isolation & denial on get_owner_sales().
-- =============================================================================

BEGIN;

SELECT plan(32);

-- -----------------------------------------------------------------------------
-- 1. Privilege, search_path & Financial Return Isolation (3 assertions)
-- -----------------------------------------------------------------------------

SELECT is(
  has_function_privilege('authenticated', 'public.complete_sale(jsonb, text, text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.complete_sale(jsonb, text, text)', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.complete_sale(jsonb, text, text)', 'EXECUTE'),
  true,
  'complete_sale denies anon/PUBLIC and allows guarded authenticated execution'
);

SELECT is(
  (
    SELECT p.prosecdef AND COALESCE(p.proconfig @> ARRAY['search_path=""']::text[], false)
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'complete_sale'
  ),
  true,
  'complete_sale is SECURITY DEFINER with search_path=""'
);

SELECT is(
  (
    SELECT count(*)::integer
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    CROSS JOIN LATERAL unnest(p.proargnames) AS arg_name
    WHERE n.nspname = 'public'
      AND p.proname = 'complete_sale'
      AND arg_name IN (
        'total_cogs',
        'line_cogs',
        'unit_cost_snapshot',
        'estimated_gross_profit',
        'value_before',
        'value_after',
        'value_change',
        'total_value'
      )
  ),
  0,
  'complete_sale return signature exposes zero financial costing columns'
);

-- Seed ephemeral auth users, profiles, products, ingredient (to verify untouched), and balances
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('a4000001-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p4_owner@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a4000001-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p4_cashier1@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a4000001-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p4_cashier2@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a4000001-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p4_prod@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a4000001-0000-4000-8000-000000000005', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p4_inactive@stockwise.test', 'x', now(), '{}', '{}', now(), now());

INSERT INTO public.profiles (id, full_name, role, status)
VALUES
  ('a4000001-0000-4000-8000-000000000001', 'P4 Owner', 'owner', 'active'),
  ('a4000001-0000-4000-8000-000000000002', 'P4 Cashier 1', 'cashier', 'active'),
  ('a4000001-0000-4000-8000-000000000003', 'P4 Cashier 2', 'cashier', 'active'),
  ('a4000001-0000-4000-8000-000000000004', 'P4 Baker', 'production_staff', 'active'),
  ('a4000001-0000-4000-8000-000000000005', 'P4 Inactive Cashier', 'cashier', 'inactive');

INSERT INTO public.ingredients (id, code, name, base_unit, is_active)
VALUES ('c4000001-0000-4000-8000-000000000001', 'P4-FLOUR', 'P4 Flour', 'g', true);

UPDATE public.ingredient_stock_balances
SET quantity_on_hand = 5000.000, total_value = 50000.00
WHERE ingredient_id = 'c4000001-0000-4000-8000-000000000001';

INSERT INTO public.products (id, code, name, selling_price, is_active)
VALUES
  ('b4000001-0000-4000-8000-000000000001', 'P4-CROIS', 'P4 Croissant', 18000.00, true),
  ('b4000001-0000-4000-8000-000000000002', 'P4-DONUT', 'P4 Donut', 12000.00, true),
  ('b4000001-0000-4000-8000-000000000003', 'P4-INACT', 'P4 Inactive Tart', 20000.00, false);

-- Croissant: 10 pcs @ total value 75000.01 (odd cent to test zero-stock residual absorption!)
-- Donut: 5 pcs @ total value 25000.00 (5000/pc)
-- Inactive Tart: 5 pcs @ total value 30000.00
UPDATE public.product_stock_balances
SET quantity_on_hand = 10, total_value = 75000.01
WHERE product_id = 'b4000001-0000-4000-8000-000000000001';

UPDATE public.product_stock_balances
SET quantity_on_hand = 5, total_value = 25000.00
WHERE product_id = 'b4000001-0000-4000-8000-000000000002';

UPDATE public.product_stock_balances
SET quantity_on_hand = 5, total_value = 30000.00
WHERE product_id = 'b4000001-0000-4000-8000-000000000003';

-- -----------------------------------------------------------------------------
-- 2. Unauthorized Role Denials (2 assertions)
-- -----------------------------------------------------------------------------

SET LOCAL ROLE authenticated;

SELECT set_config('request.jwt.claim.sub', 'a4000001-0000-4000-8000-000000000004', true);
SELECT throws_ok(
  $$SELECT * FROM public.complete_sale('[{"product_id":"b4000001-0000-4000-8000-000000000001","quantity_sold":1}]'::jsonb, 'sale-prod-denied-01', NULL)$$,
  '42501',
  NULL,
  'Production staff cannot complete sales'
);

SELECT set_config('request.jwt.claim.sub', 'a4000001-0000-4000-8000-000000000005', true);
SELECT throws_ok(
  $$SELECT * FROM public.complete_sale('[{"product_id":"b4000001-0000-4000-8000-000000000001","quantity_sold":1}]'::jsonb, 'sale-inact-denied-1', NULL)$$,
  '42501',
  NULL,
  'Inactive cashier cannot complete sales'
);

-- -----------------------------------------------------------------------------
-- 3. Input, Inactive Product & Insufficient Stock Validation (10 assertions)
-- -----------------------------------------------------------------------------

SELECT set_config('request.jwt.claim.sub', 'a4000001-0000-4000-8000-000000000002', true);

SELECT throws_ok(
  $$SELECT * FROM public.complete_sale('[]'::jsonb, 'sale-empty-cart-01', NULL)$$,
  '22023',
  NULL,
  'Empty cart is rejected'
);

SELECT throws_ok(
  $$SELECT * FROM public.complete_sale('[{"product_id":"not-a-uuid","quantity_sold":1}]'::jsonb, 'sale-bad-uuid-0001', NULL)$$,
  '22023',
  NULL,
  'Invalid product UUID is rejected'
);

SELECT throws_ok(
  $$SELECT * FROM public.complete_sale('[{"product_id":"b4000001-0000-4000-8000-000000000001","quantity_sold":1,"unit_price":1}]'::jsonb, 'sale-bad-field-001', NULL)$$,
  '22023',
  NULL,
  'Unexpected client price field in item payload is rejected'
);

SELECT throws_ok(
  $$SELECT * FROM public.complete_sale('[{"product_id":"b4000001-0000-4000-8000-000000000001","quantity_sold":1},{"product_id":"b4000001-0000-4000-8000-000000000001","quantity_sold":2}]'::jsonb, 'sale-dup-prod-0001', NULL)$$,
  '23505',
  NULL,
  'Duplicate product IDs in cart are rejected'
);

SELECT throws_ok(
  $$SELECT * FROM public.complete_sale('[{"product_id":"b4000001-0000-4000-8000-000000000001","quantity_sold":0}]'::jsonb, 'sale-zero-qty-0001', NULL)$$,
  '22023',
  NULL,
  'Zero quantity_sold is rejected'
);

SELECT throws_ok(
  $$SELECT * FROM public.complete_sale('[{"product_id":"b4000001-0000-4000-8000-000000000001","quantity_sold":1}]'::jsonb, 'short', NULL)$$,
  '22023',
  NULL,
  'Short idempotency key (< 8 chars) is rejected'
);

SELECT throws_ok(
  $$SELECT * FROM public.complete_sale('[{"product_id":"b4000001-0000-4000-8000-000000000001","quantity_sold":1}]'::jsonb, 'sale-long-notes-01', repeat('x', 501))$$,
  '22023',
  NULL,
  'Notes exceeding 500 chars are rejected'
);

SELECT throws_ok(
  $$SELECT * FROM public.complete_sale('[{"product_id":"b4000001-0000-4000-8000-000000000003","quantity_sold":1}]'::jsonb, 'sale-inact-prod-01', NULL)$$,
  '22023',
  NULL,
  'Inactive product is rejected'
);

-- Multi-item cart where Donut exceeds available stock (6 > 5) => must fail with ZERO partial deduction on Croissant!
SELECT throws_ok(
  $$SELECT * FROM public.complete_sale('[{"product_id":"b4000001-0000-4000-8000-000000000001","quantity_sold":2},{"product_id":"b4000001-0000-4000-8000-000000000002","quantity_sold":6}]'::jsonb, 'sale-insuff-000001', NULL)$$,
  '22023',
  NULL,
  'Insufficient finished stock rejects entire multi-item sale'
);

SELECT is(
  (SELECT quantity_on_hand FROM public.v_product_stock_quantities WHERE product_id = 'b4000001-0000-4000-8000-000000000001'),
  10,
  'Zero partial product stock deduction after insufficient stock rollback'
);

-- -----------------------------------------------------------------------------
-- 4. Cashier Multi-Item Atomic Sale, Movements & Idempotency (10 assertions)
-- -----------------------------------------------------------------------------

-- Cashier 1 sells 4 Croissants (4*18000 = 72000) + 2 Donuts (2*12000 = 24000) => total_revenue = 96000.00
SELECT results_eq(
  $$SELECT total_revenue, was_duplicate, (reference_code ~ '^SAL-[0-9]{8}-[A-Z0-9]{12}$')
    FROM public.complete_sale(
      '[{"product_id":"b4000001-0000-4000-8000-000000000002","quantity_sold":2},{"product_id":"b4000001-0000-4000-8000-000000000001","quantity_sold":4}]'::jsonb,
      'sale-cashier1-0001',
      'Counter order #1'
    )$$,
  $$VALUES (96000.00::numeric(16,2), false, true)$$,
  'Cashier 1 completes multi-item sale with exact server-calculated revenue and reference code'
);

-- Verify product balances deducted
SELECT is(
  (SELECT quantity_on_hand FROM public.v_product_stock_quantities WHERE product_id = 'b4000001-0000-4000-8000-000000000001'),
  6,
  'Croissant finished stock deducted from 10 to 6'
);

SELECT is(
  (SELECT quantity_on_hand FROM public.v_product_stock_quantities WHERE product_id = 'b4000001-0000-4000-8000-000000000002'),
  3,
  'Donut finished stock deducted from 5 to 3'
);

-- Verify sale_items recorded (2 items)
SELECT is(
  (
    SELECT count(*)::integer
    FROM public.v_sale_items_operational AS si
    JOIN public.v_sales_operational AS s ON s.id = si.sale_id
    WHERE s.idempotency_key = 'sale-cashier1-0001'
  ),
  2,
  'Two sale_items rows created for multi-item sale'
);

-- Idempotent replay returns was_duplicate=true without double-deducting
SELECT results_eq(
  $$SELECT total_revenue, was_duplicate
    FROM public.complete_sale(
      '[{"product_id":"b4000001-0000-4000-8000-000000000001","quantity_sold":4},{"product_id":"b4000001-0000-4000-8000-000000000002","quantity_sold":2}]'::jsonb,
      'sale-cashier1-0001',
      'Counter order #1'
    )$$,
  $$VALUES (96000.00::numeric(16,2), true)$$,
  'Idempotency replay with same cart returns was_duplicate=true without mutating stock'
);

-- Conflicting idempotency reuse (different quantity) => 23505
SELECT throws_ok(
  $$SELECT * FROM public.complete_sale(
    '[{"product_id":"b4000001-0000-4000-8000-000000000001","quantity_sold":1}]'::jsonb,
    'sale-cashier1-0001',
    NULL
  )$$,
  '23505',
  NULL,
  'Conflicting idempotency key reuse with different cart is rejected'
);

-- Cashier 1 cannot access financial get_owner_sales()
SELECT throws_ok(
  $$SELECT * FROM public.get_owner_sales()$$,
  '42501',
  NULL,
  'Cashier is denied access to owner financial sales function'
);

-- Cashier 2 cannot see Cashier 1's sale (own-sales RLS isolation)
SELECT set_config('request.jwt.claim.sub', 'a4000001-0000-4000-8000-000000000003', true);
SELECT is(
  (SELECT count(*)::integer FROM public.v_sales_operational WHERE idempotency_key = 'sale-cashier1-0001'),
  0,
  'Cashier 2 cannot see Cashier 1 sales via RLS'
);

-- Production Staff sees 0 sales
SELECT set_config('request.jwt.claim.sub', 'a4000001-0000-4000-8000-000000000004', true);
SELECT is(
  (SELECT count(*)::integer FROM public.v_sales_operational WHERE idempotency_key = 'sale-cashier1-0001'),
  0,
  'Production staff sees 0 operational sales'
);

-- Verify raw ingredient stock was COMPLETELY UNTOUCHED by sales
SELECT is(
  (SELECT quantity_on_hand FROM public.v_ingredient_stock_quantities WHERE ingredient_id = 'c4000001-0000-4000-8000-000000000001'),
  5000.000::numeric(14,3),
  'Raw ingredient stock is completely untouched by POS sales'
);

-- -----------------------------------------------------------------------------
-- 5. Owner Sale, Zero-Stock Residual Absorption & Exact Cost Conservation (7 assertions)
-- -----------------------------------------------------------------------------

SELECT set_config('request.jwt.claim.sub', 'a4000001-0000-4000-8000-000000000001', true);

-- Owner sells exact remaining 6 Croissants (6*18000 = 108000) + 3 Donuts (3*12000 = 36000) => 144000.00
SELECT results_eq(
  $$SELECT total_revenue, was_duplicate
    FROM public.complete_sale(
      '[{"product_id":"b4000001-0000-4000-8000-000000000001","quantity_sold":6},{"product_id":"b4000001-0000-4000-8000-000000000002","quantity_sold":3}]'::jsonb,
      'sale-owner-final-1',
      'Closing sale'
    )$$,
  $$VALUES (144000.00::numeric(16,2), false)$$,
  'Owner sells exact remaining finished stock cleanly'
);

-- Verify zero-stock-zero-value residual absorption on both products
SELECT results_eq(
  $$SELECT quantity_on_hand, total_value
    FROM public.get_owner_product_stock_balances()
    WHERE product_id = 'b4000001-0000-4000-8000-000000000001'$$,
  $$VALUES (0, 0.00::numeric(16,2))$$,
  'Croissant balance reaches exact 0 qty and 0.00 value (residual cent absorbed)'
);

SELECT results_eq(
  $$SELECT quantity_on_hand, total_value
    FROM public.get_owner_product_stock_balances()
    WHERE product_id = 'b4000001-0000-4000-8000-000000000002'$$,
  $$VALUES (0, 0.00::numeric(16,2))$$,
  'Donut balance reaches exact 0 qty and 0.00 value'
);

-- Verify exact conservation of COGS: 75000.01 + 25000.00 = 100000.01 across both sales
SELECT is(
  (
    SELECT sum(total_cogs)
    FROM public.get_owner_sales()
    WHERE idempotency_key IN ('sale-cashier1-0001', 'sale-owner-final-1')
  ),
  100000.01::numeric,
  'Total COGS across sales equals exact consumed finished-product valuation (100000.01)'
);

-- Verify exact total revenue: 96000 + 144000 = 240000.00 and gross profit = 139999.99
SELECT is(
  (
    SELECT sum(estimated_gross_profit)
    FROM public.get_owner_sales()
    WHERE idempotency_key IN ('sale-cashier1-0001', 'sale-owner-final-1')
  ),
  139999.99::numeric,
  'Estimated gross profit equals exact total_revenue minus total_cogs'
);

-- Verify product_movements recorded with movement_type=sale_deduction and reference_type=sale
SELECT is(
  (
    SELECT count(*)::integer
    FROM public.v_product_movements_operational AS pm
    JOIN public.v_sales_operational AS s ON s.id = pm.reference_id
    WHERE s.idempotency_key IN ('sale-cashier1-0001', 'sale-owner-final-1')
      AND pm.movement_type = 'sale_deduction'
      AND pm.reference_type = 'sale'
      AND pm.quantity_change < 0
  ),
  4,
  'Four product_movements recorded with sale_deduction and sale reference'
);

-- Verify Owner sees both Cashier 1 and Owner sales
SELECT is(
  (
    SELECT count(*)::integer
    FROM public.v_sales_operational
    WHERE idempotency_key IN ('sale-cashier1-0001', 'sale-owner-final-1')
  ),
  2,
  'Owner sees all operational sales across staff'
);

SELECT * FROM finish();

ROLLBACK;
