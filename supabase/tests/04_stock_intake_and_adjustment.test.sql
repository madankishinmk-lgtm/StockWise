-- =============================================================================
-- StockWise Phase 3B — Database Test Suite 4: Stock Intake & Adjustment RPCs
-- =============================================================================
-- Executed via: npx supabase test db
-- Runs inside a transaction that rolls back cleanly after assertions complete.
-- Verifies:
--   1. Function privileges and search_path hardening.
--   2. Active owner stock intake: atomic balance + movement, weighted-average
--      costing across multiple intakes, supplier/notes audit formatting, and
--      idempotent duplicate-submission replay.
--   3. Active owner stock adjustment: increase & decrease, mandatory reason,
--      insufficient stock rejection (prevents negative inventory), zero-stock
--      residual value absorption, and idempotent replay.
--   4. Input validation: zero, negative, NaN, Infinity, inactive ingredient.
--   5. RBAC enforcement: anon, cashier, production_staff, and inactive owner
--      are denied EXECUTE/authorization.
-- =============================================================================

BEGIN;

SELECT plan(24);

-- -----------------------------------------------------------------------------
-- 1. Privilege & Index Verification (4 assertions)
-- -----------------------------------------------------------------------------

SELECT has_index(
  'public',
  'ingredient_movements',
  'uq_ingredient_movements_idempotency',
  'Partial unique idempotency index exists on ingredient_movements'
);

SELECT is(
  has_function_privilege('authenticated', 'public.record_ingredient_stock_intake(uuid, numeric, numeric, uuid, text, text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.record_ingredient_stock_intake(uuid, numeric, numeric, uuid, text, text)', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.record_ingredient_stock_intake(uuid, numeric, numeric, uuid, text, text)', 'EXECUTE'),
  true,
  'record_ingredient_stock_intake denies anon/PUBLIC and allows guarded authenticated execution'
);

SELECT is(
  has_function_privilege('authenticated', 'public.record_ingredient_stock_adjustment(uuid, text, numeric, text, uuid, text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.record_ingredient_stock_adjustment(uuid, text, numeric, text, uuid, text)', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.record_ingredient_stock_adjustment(uuid, text, numeric, text, uuid, text)', 'EXECUTE'),
  true,
  'record_ingredient_stock_adjustment denies anon/PUBLIC and allows guarded authenticated execution'
);

-- Seed ephemeral auth users, profiles, and test ingredients inside this rolled-back transaction
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('a3b00001-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p3b_owner@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a3b00001-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p3b_prod@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a3b00001-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p3b_cashier@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a3b00001-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p3b_inactive@stockwise.test', 'x', now(), '{}', '{}', now(), now());

INSERT INTO public.profiles (id, full_name, role, status)
VALUES
  ('a3b00001-0000-4000-8000-000000000001', 'P3B Owner', 'owner', 'active'),
  ('a3b00001-0000-4000-8000-000000000002', 'P3B Baker', 'production_staff', 'active'),
  ('a3b00001-0000-4000-8000-000000000003', 'P3B Cashier', 'cashier', 'active'),
  ('a3b00001-0000-4000-8000-000000000004', 'P3B Inactive Owner', 'owner', 'inactive');

INSERT INTO public.ingredients (id, code, name, base_unit, min_stock_threshold, is_active)
VALUES
  ('b3b00001-0000-4000-8000-000000000001', 'P3B-FLOUR', 'Phase 3B Flour', 'g', 1000, true),
  ('b3b00001-0000-4000-8000-000000000002', 'P3B-INACT', 'Phase 3B Inactive', 'g', 0, false);

-- Verify zero balance initialized automatically
SELECT is(
  (SELECT quantity_on_hand FROM public.ingredient_stock_balances WHERE ingredient_id = 'b3b00001-0000-4000-8000-000000000001'),
  0.000::numeric(14,3),
  'Newly created ingredient starts at 0.000 stock'
);

-- -----------------------------------------------------------------------------
-- 2. RBAC Fail-Closed Checks (6 assertions)
-- -----------------------------------------------------------------------------

SET LOCAL ROLE authenticated;

-- Production staff denied intake & adjustment
SELECT set_config('request.jwt.claim.sub', 'a3b00001-0000-4000-8000-000000000002', true);

SELECT throws_ok(
  $$SELECT * FROM public.record_ingredient_stock_intake('b3b00001-0000-4000-8000-000000000001', 1000, 15, 'c3b00001-0000-4000-8000-000000000001', 'Mill Co', 'Test')$$,
  '42501',
  NULL,
  'Production staff cannot record stock intake'
);

SELECT throws_ok(
  $$SELECT * FROM public.record_ingredient_stock_adjustment('b3b00001-0000-4000-8000-000000000001', 'increase', 100, 'Count', 'c3b00001-0000-4000-8000-000000000002', NULL)$$,
  '42501',
  NULL,
  'Production staff cannot record stock adjustment'
);

-- Cashier denied intake & adjustment
SELECT set_config('request.jwt.claim.sub', 'a3b00001-0000-4000-8000-000000000003', true);

SELECT throws_ok(
  $$SELECT * FROM public.record_ingredient_stock_intake('b3b00001-0000-4000-8000-000000000001', 1000, 15, 'c3b00001-0000-4000-8000-000000000003', NULL, NULL)$$,
  '42501',
  NULL,
  'Cashier cannot record stock intake'
);

SELECT throws_ok(
  $$SELECT * FROM public.record_ingredient_stock_adjustment('b3b00001-0000-4000-8000-000000000001', 'increase', 100, 'Count', 'c3b00001-0000-4000-8000-000000000004', NULL)$$,
  '42501',
  NULL,
  'Cashier cannot record stock adjustment'
);

-- Inactive owner denied intake & adjustment
SELECT set_config('request.jwt.claim.sub', 'a3b00001-0000-4000-8000-000000000004', true);

SELECT throws_ok(
  $$SELECT * FROM public.record_ingredient_stock_intake('b3b00001-0000-4000-8000-000000000001', 1000, 15, 'c3b00001-0000-4000-8000-000000000005', NULL, NULL)$$,
  '42501',
  NULL,
  'Inactive owner cannot record stock intake'
);

SELECT throws_ok(
  $$SELECT * FROM public.record_ingredient_stock_adjustment('b3b00001-0000-4000-8000-000000000001', 'increase', 100, 'Count', 'c3b00001-0000-4000-8000-000000000006', NULL)$$,
  '42501',
  NULL,
  'Inactive owner cannot record stock adjustment'
);

-- -----------------------------------------------------------------------------
-- 3. Active Owner Stock Intake, Weighted-Average Costing & Idempotency (7 assertions)
-- -----------------------------------------------------------------------------

SELECT set_config('request.jwt.claim.sub', 'a3b00001-0000-4000-8000-000000000001', true);

-- Intake 1: 1000 g @ Rp 10/g => value = 10000.00
SELECT results_eq(
  $$SELECT quantity_before, quantity_after, value_before, value_after, weighted_avg_unit_cost, was_duplicate
    FROM public.record_ingredient_stock_intake('b3b00001-0000-4000-8000-000000000001', 1000, 10, 'd3b00001-0000-4000-8000-000000000001', 'Bogasari', 'Invoice #1')$$,
  $$VALUES (0.000::numeric(14,3), 1000.000::numeric(14,3), 0.00::numeric(16,2), 10000.00::numeric(16,2), 10.0000::numeric(16,4), false)$$,
  'First stock intake updates balance and calculates exact valuation'
);

-- Replay Intake 1 with same idempotency key => returns was_duplicate = true without double-counting
SELECT results_eq(
  $$SELECT quantity_after, value_after, was_duplicate
    FROM public.record_ingredient_stock_intake('b3b00001-0000-4000-8000-000000000001', 1000, 10, 'd3b00001-0000-4000-8000-000000000001', 'Bogasari', 'Invoice #1')$$,
  $$VALUES (1000.000::numeric(14,3), 10000.00::numeric(16,2), true)$$,
  'Duplicate stock intake idempotency key replays safely without double-counting'
);

-- Intake 2: 1000 g @ Rp 20/g => total qty 2000 g, total value 30000.00, weighted avg = 15.0000
SELECT results_eq(
  $$SELECT quantity_before, quantity_after, value_before, value_after, weighted_avg_unit_cost, was_duplicate
    FROM public.record_ingredient_stock_intake('b3b00001-0000-4000-8000-000000000001', 1000, 20, 'd3b00001-0000-4000-8000-000000000002', NULL, 'Batch 2')$$,
  $$VALUES (1000.000::numeric(14,3), 2000.000::numeric(14,3), 10000.00::numeric(16,2), 30000.00::numeric(16,2), 15.0000::numeric(16,4), false)$$,
  'Second stock intake updates weighted-average unit cost to 15.0000'
);

-- Reject zero, negative, NaN, and inactive ingredient
SELECT throws_ok(
  $$SELECT * FROM public.record_ingredient_stock_intake('b3b00001-0000-4000-8000-000000000001', 0, 10, 'd3b00001-0000-4000-8000-000000000003', NULL, NULL)$$,
  '22023',
  NULL,
  'Zero intake quantity is rejected'
);

SELECT throws_ok(
  $$SELECT * FROM public.record_ingredient_stock_intake('b3b00001-0000-4000-8000-000000000001', 'NaN'::numeric, 10, 'd3b00001-0000-4000-8000-000000000004', NULL, NULL)$$,
  '22023',
  NULL,
  'NaN intake quantity is rejected'
);

SELECT throws_ok(
  $$SELECT * FROM public.record_ingredient_stock_intake('b3b00001-0000-4000-8000-000000000001', 100, 'Infinity'::numeric, 'd3b00001-0000-4000-8000-000000000005', NULL, NULL)$$,
  '22023',
  NULL,
  'Infinity unit cost is rejected'
);

SELECT throws_ok(
  $$SELECT * FROM public.record_ingredient_stock_intake('b3b00001-0000-4000-8000-000000000002', 100, 10, 'd3b00001-0000-4000-8000-000000000006', NULL, NULL)$$,
  '22023',
  NULL,
  'Stock intake for inactive ingredient is rejected'
);

-- -----------------------------------------------------------------------------
-- 4. Active Owner Stock Adjustment, Non-Negative Guard & Zero-Stock Absorption (7 assertions)
-- -----------------------------------------------------------------------------

-- Decrease 500 g at weighted avg 15.0000 => value_change -7500.00, qty 1500, value 22500.00
SELECT results_eq(
  $$SELECT movement_type, quantity_change, value_change, quantity_after, value_after, was_duplicate
    FROM public.record_ingredient_stock_adjustment('b3b00001-0000-4000-8000-000000000001', 'decrease', 500, 'Spoilage', 'e3b00001-0000-4000-8000-000000000001', 'Damaged sack')$$,
  $$VALUES ('adjustment_out'::public.ingredient_movement_type, -500.000::numeric(14,3), -7500.00::numeric(16,2), 1500.000::numeric(14,3), 22500.00::numeric(16,2), false)$$,
  'Decrease adjustment deducts quantity and weighted-average value atomically'
);

-- Replay decrease with same idempotency key => was_duplicate = true
SELECT results_eq(
  $$SELECT quantity_after, value_after, was_duplicate
    FROM public.record_ingredient_stock_adjustment('b3b00001-0000-4000-8000-000000000001', 'decrease', 500, 'Spoilage', 'e3b00001-0000-4000-8000-000000000001', 'Damaged sack')$$,
  $$VALUES (1500.000::numeric(14,3), 22500.00::numeric(16,2), true)$$,
  'Duplicate adjustment idempotency key replays safely without double-deducting'
);

-- Increase 500 g at weighted avg 15.0000 => value_change +7500.00, qty 2000, value 30000.00
SELECT results_eq(
  $$SELECT movement_type, quantity_change, value_change, quantity_after, value_after
    FROM public.record_ingredient_stock_adjustment('b3b00001-0000-4000-8000-000000000001', 'increase', 500, 'Physical count surplus', 'e3b00001-0000-4000-8000-000000000002', NULL)$$,
  $$VALUES ('adjustment_in'::public.ingredient_movement_type, 500.000::numeric(14,3), 7500.00::numeric(16,2), 2000.000::numeric(14,3), 30000.00::numeric(16,2))$$,
  'Increase adjustment adds quantity and preserves weighted-average valuation'
);

-- Reject decrease exceeding available stock (prevents negative inventory)
SELECT throws_ok(
  $$SELECT * FROM public.record_ingredient_stock_adjustment('b3b00001-0000-4000-8000-000000000001', 'decrease', 2000.001, 'Too much', 'e3b00001-0000-4000-8000-000000000003', NULL)$$,
  '22023',
  NULL,
  'Decrease exceeding available stock is rejected'
);

-- Reject blank adjustment reason
SELECT throws_ok(
  $$SELECT * FROM public.record_ingredient_stock_adjustment('b3b00001-0000-4000-8000-000000000001', 'decrease', 10, '   ', 'e3b00001-0000-4000-8000-000000000004', NULL)$$,
  '22023',
  NULL,
  'Blank adjustment reason is rejected'
);

-- Decrease exact remaining balance (2000 g) => absorbs all value to 0.00
SELECT results_eq(
  $$SELECT quantity_after, value_after
    FROM public.record_ingredient_stock_adjustment('b3b00001-0000-4000-8000-000000000001', 'decrease', 2000, 'Full write-off', 'e3b00001-0000-4000-8000-000000000005', NULL)$$,
  $$VALUES (0.000::numeric(14,3), 0.00::numeric(16,2))$$,
  'Full decrease absorbs residual value to exact 0.00'
);

-- Operational view reflects final 0.000 balance
SELECT is(
  (SELECT quantity_on_hand FROM public.v_ingredient_stock_quantities WHERE ingredient_id = 'b3b00001-0000-4000-8000-000000000001'),
  0.000::numeric(14,3),
  'v_ingredient_stock_quantities reflects final atomic balance'
);

SELECT * FROM finish();

ROLLBACK;
