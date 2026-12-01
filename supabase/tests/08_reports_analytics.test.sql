-- =============================================================================
-- StockWise Phase 5.1 — Database Test Suite 8: Reports & Analytics RPCs
-- =============================================================================
-- Executed via: npx supabase test db
-- Runs inside a transaction that rolls back cleanly after assertions complete.
-- Verifies:
--   1. Supporting time-range indexes and catalog SECURITY DEFINER / search_path
--      / EXECUTE privilege hardening across all 8 reporting RPCs.
--   2. Role authorization matrix: active Owner allowed; Cashier, Production
--      Staff, inactive Owner, and anon denied (SQLSTATE 42501).
--   3. Parameter validation: NULL dates, inverted ranges, >366-day ranges,
--      366-day boundary, and invalid granularity.
--   4. Sales summary & product sales financial accuracy: exact NUMERIC math,
--      Estimated Gross Profit, margin %, ATV, empty/zero-division safety,
--      no header fan-out duplication, and historical inactive product inclusion.
--   5. Asia/Jakarta (WIB) timezone boundary grouping and gap-filled day / week
--      / month trend series.
--   6. Inventory valuation, low-stock/critical classification, and movement
--      summary by movement_type (no cross-unit quantity summation).
--   7. Production summary, trend, and consumption (filtered by produced_at,
--      including inactive products, zero double-counting with ingredient_movements).
-- =============================================================================

BEGIN;

SELECT plan(42);

-- -----------------------------------------------------------------------------
-- 1. Supporting Indexes & Catalog Security Hardening (4 assertions)
-- -----------------------------------------------------------------------------

SELECT is(
  (
    SELECT count(*)::integer
    FROM pg_catalog.pg_indexes
    WHERE schemaname = 'public'
      AND indexname IN (
        'idx_ingredient_movements_moved_at',
        'idx_ingredient_movements_type_moved_at',
        'idx_product_movements_moved_at',
        'idx_production_batches_produced_at'
      )
  ),
  4,
  'All 4 Phase 5.1 reporting time-range indexes exist'
);

SELECT is(
  (
    SELECT count(*)::integer
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'get_report_sales_summary',
        'get_report_sales_trend',
        'get_report_product_sales',
        'get_report_inventory_summary',
        'get_report_ingredient_movements_summary',
        'get_report_production_summary',
        'get_report_production_trend',
        'get_report_production_consumption'
      )
      AND p.prosecdef = true
      AND COALESCE(p.proconfig @> ARRAY['search_path=""']::text[], false)
  ),
  8,
  'All 8 reporting RPCs are SECURITY DEFINER with search_path=""'
);

SELECT is(
  (
    SELECT count(*)::integer
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname LIKE 'get_report_%'
      AND (
        has_function_privilege('public', p.oid, 'EXECUTE')
        OR has_function_privilege('anon', p.oid, 'EXECUTE')
      )
  ),
  0,
  'Zero reporting RPCs grant EXECUTE to PUBLIC or anon'
);

SELECT is(
  (
    SELECT count(*)::integer
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname LIKE 'get_report_%'
      AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
  ),
  8,
  'All 8 reporting RPCs grant guarded EXECUTE to authenticated'
);

-- -----------------------------------------------------------------------------
-- Seed Ephemeral Test Data (Rolled back cleanly at ROLLBACK)
-- -----------------------------------------------------------------------------
-- Uses an isolated future historical window (2025-07-01..2025-09-30) so any
-- existing local rows in other dates cannot interfere with assertions.

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('a5000001-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p5_owner@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a5000001-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000000', 'authenticated', 'authenticated', 'p5_cashier@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a5000001-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p5_prod@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a5000001-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p5_inactive_owner@stockwise.test', 'x', now(), '{}', '{}', now(), now());

INSERT INTO public.profiles (id, full_name, role, status)
VALUES
  ('a5000001-0000-4000-8000-000000000001', 'P5 Owner', 'owner', 'active'),
  ('a5000001-0000-4000-8000-000000000002', 'P5 Cashier', 'cashier', 'active'),
  ('a5000001-0000-4000-8000-000000000003', 'P5 Baker', 'production_staff', 'active'),
  ('a5000001-0000-4000-8000-000000000004', 'P5 Inactive Owner', 'owner', 'inactive');

-- Ingredients: 1 active normal (g), 1 active low-stock (ml), 1 active critical (pcs)
INSERT INTO public.ingredients (id, code, name, base_unit, min_stock_threshold, is_active)
VALUES
  ('c5000001-0000-4000-8000-000000000001', 'P5-FLOUR', 'P5 Flour', 'g', 1000.000, true),
  ('c5000001-0000-4000-8000-000000000002', 'P5-MILK', 'P5 Milk', 'ml', 500.000, true),
  ('c5000001-0000-4000-8000-000000000003', 'P5-EGG', 'P5 Egg', 'pcs', 20.000, true);

UPDATE public.ingredient_stock_balances SET quantity_on_hand = 2000.000, total_value = 40000.00 WHERE ingredient_id = 'c5000001-0000-4000-8000-000000000001';
UPDATE public.ingredient_stock_balances SET quantity_on_hand = 250.000, total_value = 7500.00 WHERE ingredient_id = 'c5000001-0000-4000-8000-000000000002';
UPDATE public.ingredient_stock_balances SET quantity_on_hand = 0.000, total_value = 0.00 WHERE ingredient_id = 'c5000001-0000-4000-8000-000000000003';

-- Products: 1 active (normal), 1 inactive (historical sales & production; catalog price later raised to 99999.00)
INSERT INTO public.products (id, code, name, selling_price, min_stock_threshold, is_active)
VALUES
  ('d5000001-0000-4000-8000-000000000001', 'P5-BREAD', 'P5 Bread', 20000.00, 5, true),
  ('d5000001-0000-4000-8000-000000000002', 'P5-OLDCAKE', 'P5 Discontinued Cake', 99999.00, 5, false);

UPDATE public.product_stock_balances SET quantity_on_hand = 12, total_value = 120000.00 WHERE product_id = 'd5000001-0000-4000-8000-000000000001';
UPDATE public.product_stock_balances SET quantity_on_hand = 0, total_value = 0.00 WHERE product_id = 'd5000001-0000-4000-8000-000000000002';

-- Production Batches in July 2025 (WIB):
-- Batch 1: 2025-07-01 16:40:00+00 = 2025-07-01 23:40:00+07 (WIB 2025-07-01), P5-BREAD, 10 units, cost 100000.00
-- Batch 2: 2025-07-01 17:20:00+00 = 2025-07-02 00:20:00+07 (WIB 2025-07-02), P5-OLDCAKE (inactive), 5 units, cost 75000.00
INSERT INTO public.production_batches (id, reference_code, product_id, quantity_produced, total_ingredient_cost, unit_cost_snapshot, produced_by, idempotency_key, produced_at)
VALUES
  ('b5000001-0000-4000-8000-000000000001', 'PRD-P5-001', 'd5000001-0000-4000-8000-000000000001', 10, 100000.00, 10000.0000, 'a5000001-0000-4000-8000-000000000003', 'p5-batch-idem-0001', '2025-07-01 16:40:00+00'),
  ('b5000001-0000-4000-8000-000000000002', 'PRD-P5-002', 'd5000001-0000-4000-8000-000000000002', 5, 75000.00, 15000.0000, 'a5000001-0000-4000-8000-000000000001', 'p5-batch-idem-0002', '2025-07-01 17:20:00+00');

-- Production Consumptions (authoritative consumption records):
INSERT INTO public.production_consumptions (production_batch_id, ingredient_id, consumed_quantity, unit_cost_snapshot, total_cost)
VALUES
  ('b5000001-0000-4000-8000-000000000001', 'c5000001-0000-4000-8000-000000000001', 1000.000, 20.0000, 20000.00),
  ('b5000001-0000-4000-8000-000000000001', 'c5000001-0000-4000-8000-000000000002', 500.000, 30.0000, 15000.00),
  ('b5000001-0000-4000-8000-000000000002', 'c5000001-0000-4000-8000-000000000001', 500.000, 20.0000, 10000.00);

-- Ingredient Movements in July 2025 (including matching production_consumption rows to prove zero double-counting!):
INSERT INTO public.ingredient_movements (ingredient_id, movement_type, quantity_change, unit_cost_snapshot, value_change, quantity_before, quantity_after, value_before, value_after, reference_type, reference_id, performed_by, moved_at)
VALUES
  ('c5000001-0000-4000-8000-000000000001', 'stock_in', 3000.000, 20.0000, 60000.00, 0.000, 3000.000, 0.00, 60000.00, 'stock_intake', 'e5000001-0000-4000-8000-000000000001', 'a5000001-0000-4000-8000-000000000001', '2025-07-01 02:00:00+00'),
  ('c5000001-0000-4000-8000-000000000001', 'production_consumption', -1000.000, 20.0000, -20000.00, 3000.000, 2000.000, 60000.00, 40000.00, 'production_batch', 'b5000001-0000-4000-8000-000000000001', 'a5000001-0000-4000-8000-000000000003', '2025-07-01 16:40:00+00'),
  ('c5000001-0000-4000-8000-000000000002', 'adjustment_out', -50.000, 30.0000, -1500.00, 300.000, 250.000, 9000.00, 7500.00, 'manual_adjustment', 'e5000001-0000-4000-8000-000000000002', 'a5000001-0000-4000-8000-000000000001', '2025-07-02 05:00:00+00');

-- Sales in July 2025 (WIB timezone boundary test + multi-item header fan-out test + inactive product historical snapshot test):
-- Sale 1: 2025-07-01 16:30:00+00 = 2025-07-01 23:30:00+07 (WIB 2025-07-01)
--   2 line items: 2x P5-BREAD (40000 rev, 20000 cogs) + 1x P5-OLDCAKE at historical 30000 (30000 rev, 15000 cogs) => total_rev = 70000, total_cogs = 35000
-- Sale 2: 2025-07-01 17:15:00+00 = 2025-07-02 00:15:00+07 (WIB 2025-07-02)
--   1 line item: 3x P5-BREAD (60000 rev, 30000 cogs) => total_rev = 60000, total_cogs = 30000
-- Combined (2025-07-01..2025-07-03): rev = 130000.00, cogs = 65000.00, gp = 65000.00, margin = 50.00%, tx = 2, atv = 65000.00, units = 6
INSERT INTO public.sales (id, reference_code, sold_by, total_revenue, total_cogs, idempotency_key, sold_at)
VALUES
  ('f5000001-0000-4000-8000-000000000001', 'SAL-P5-001', 'a5000001-0000-4000-8000-000000000002', 70000.00, 35000.00, 'p5-sale-idem-0001', '2025-07-01 16:30:00+00'),
  ('f5000001-0000-4000-8000-000000000002', 'SAL-P5-002', 'a5000001-0000-4000-8000-000000000002', 60000.00, 30000.00, 'p5-sale-idem-0002', '2025-07-01 17:15:00+00');

INSERT INTO public.sale_items (sale_id, product_id, quantity_sold, unit_price_snapshot, unit_cost_snapshot, line_revenue, line_cogs)
VALUES
  ('f5000001-0000-4000-8000-000000000001', 'd5000001-0000-4000-8000-000000000001', 2, 20000.00, 10000.0000, 40000.00, 20000.00),
  ('f5000001-0000-4000-8000-000000000001', 'd5000001-0000-4000-8000-000000000002', 1, 30000.00, 15000.0000, 30000.00, 15000.00),
  ('f5000001-0000-4000-8000-000000000002', 'd5000001-0000-4000-8000-000000000001', 3, 20000.00, 10000.0000, 60000.00, 30000.00);

-- -----------------------------------------------------------------------------
-- 2. Authorization Matrix (10 assertions)
-- -----------------------------------------------------------------------------

-- Anon denied
SET LOCAL ROLE anon;
SELECT throws_ok(
  $$SELECT * FROM public.get_report_sales_summary('2025-07-01', '2025-07-03')$$,
  '42501',
  NULL,
  'anon is denied EXECUTE on get_report_sales_summary'
);
SELECT throws_ok(
  $$SELECT * FROM public.get_report_inventory_summary()$$,
  '42501',
  NULL,
  'anon is denied EXECUTE on get_report_inventory_summary'
);

-- Cashier denied across financial & operational owner reports
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"a5000001-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT throws_ok(
  $$SELECT * FROM public.get_report_sales_summary('2025-07-01', '2025-07-03')$$,
  '42501',
  NULL,
  'cashier is denied get_report_sales_summary (42501)'
);
SELECT throws_ok(
  $$SELECT * FROM public.get_report_product_sales('2025-07-01', '2025-07-03')$$,
  '42501',
  NULL,
  'cashier is denied get_report_product_sales (42501)'
);
SELECT throws_ok(
  $$SELECT * FROM public.get_report_inventory_summary()$$,
  '42501',
  NULL,
  'cashier is denied get_report_inventory_summary (42501)'
);
SELECT throws_ok(
  $$SELECT * FROM public.get_report_production_summary('2025-07-01', '2025-07-03')$$,
  '42501',
  NULL,
  'cashier is denied get_report_production_summary (42501)'
);

-- Production staff denied
SELECT set_config('request.jwt.claims', '{"sub":"a5000001-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT throws_ok(
  $$SELECT * FROM public.get_report_sales_summary('2025-07-01', '2025-07-03')$$,
  '42501',
  NULL,
  'production_staff is denied get_report_sales_summary (42501)'
);
SELECT throws_ok(
  $$SELECT * FROM public.get_report_ingredient_movements_summary('2025-07-01', '2025-07-03')$$,
  '42501',
  NULL,
  'production_staff is denied get_report_ingredient_movements_summary (42501)'
);
SELECT throws_ok(
  $$SELECT * FROM public.get_report_production_consumption('2025-07-01', '2025-07-03')$$,
  '42501',
  NULL,
  'production_staff is denied get_report_production_consumption (42501)'
);

-- Inactive Owner denied
SELECT set_config('request.jwt.claims', '{"sub":"a5000001-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT throws_ok(
  $$SELECT * FROM public.get_report_sales_summary('2025-07-01', '2025-07-03')$$,
  '42501',
  NULL,
  'inactive owner is denied get_report_sales_summary (42501)'
);

-- -----------------------------------------------------------------------------
-- 3. Active Owner Parameter Validation (6 assertions)
-- -----------------------------------------------------------------------------

SELECT set_config('request.jwt.claims', '{"sub":"a5000001-0000-4000-8000-000000000001","role":"authenticated"}', true);

SELECT throws_ok(
  $$SELECT * FROM public.get_report_sales_summary(NULL, '2025-07-03')$$,
  '22023',
  NULL,
  'NULL start_date is rejected (22023)'
);

SELECT throws_ok(
  $$SELECT * FROM public.get_report_sales_summary('2025-07-10', '2025-07-01')$$,
  '22023',
  NULL,
  'start_date > end_date is rejected (22023)'
);

SELECT throws_ok(
  $$SELECT * FROM public.get_report_sales_summary('2025-01-01', '2026-01-02')$$,
  '22023',
  NULL,
  'date range exceeding 366 days is rejected (22023)'
);

SELECT lives_ok(
  $$SELECT * FROM public.get_report_sales_summary('2025-01-01', '2026-01-01')$$,
  'date range of exactly 366 inclusive days is accepted'
);

SELECT throws_ok(
  $$SELECT * FROM public.get_report_sales_trend('2025-07-01', '2025-07-03', 'year')$$,
  '22023',
  NULL,
  'invalid sales trend granularity is rejected (22023)'
);

SELECT throws_ok(
  $$SELECT * FROM public.get_report_production_trend('2025-07-01', '2025-07-03', 'quarter')$$,
  '22023',
  NULL,
  'invalid production trend granularity is rejected (22023)'
);

-- -----------------------------------------------------------------------------
-- 4. Sales Summary & Product Sales Accuracy (8 assertions)
-- -----------------------------------------------------------------------------

-- Empty dataset & zero-division safety
SELECT is(
  (
    SELECT row(total_revenue, total_cogs, estimated_gross_profit, estimated_gross_margin_pct, completed_transactions, average_transaction_value, units_sold)::text
    FROM public.get_report_sales_summary('2024-01-01', '2024-01-31')
  ),
  '(0.00,0.00,0.00,0.00,0,0.00,0)',
  'empty sales date range returns exact zeros with no division-by-zero'
);

-- Multi-item sale header fan-out safety + exact NUMERIC math
SELECT is(
  (SELECT total_revenue FROM public.get_report_sales_summary('2025-07-01', '2025-07-03')),
  130000.00::numeric(16, 2),
  'sales summary total_revenue is exact without multi-item join duplication'
);

SELECT is(
  (SELECT total_cogs FROM public.get_report_sales_summary('2025-07-01', '2025-07-03')),
  65000.00::numeric(16, 2),
  'sales summary total_cogs is exact'
);

SELECT is(
  (SELECT estimated_gross_profit FROM public.get_report_sales_summary('2025-07-01', '2025-07-03')),
  65000.00::numeric(16, 2),
  'sales summary estimated_gross_profit equals total_revenue - total_cogs'
);

SELECT is(
  (
    SELECT row(estimated_gross_margin_pct, completed_transactions, average_transaction_value, units_sold)::text
    FROM public.get_report_sales_summary('2025-07-01', '2025-07-03')
  ),
  '(50.00,2,65000.00,6)',
  'sales summary margin %, tx count, ATV, and units_sold are exact'
);

-- Product sales includes inactive product using historical snapshot price (30000, NOT current 99999)
SELECT is(
  (
    SELECT row(is_active, quantity_sold, revenue, cogs, estimated_gross_profit, estimated_gross_margin_pct, transaction_count)::text
    FROM public.get_report_product_sales('2025-07-01', '2025-07-03')
    WHERE product_code = 'P5-OLDCAKE'
  ),
  '(f,1,30000.00,15000.00,15000.00,50.00,1)',
  'product sales includes inactive product using historical sale_items price/cost snapshots'
);

-- Product sales active product aggregation across 2 transactions
SELECT is(
  (
    SELECT row(quantity_sold, revenue, cogs, transaction_count)::text
    FROM public.get_report_product_sales('2025-07-01', '2025-07-03')
    WHERE product_code = 'P5-BREAD'
  ),
  '(5,100000.00,50000.00,2)',
  'product sales aggregates active product accurately across multiple sales'
);

-- Product sales sum reconciles 100% with sales summary
SELECT is(
  (SELECT SUM(revenue) FROM public.get_report_product_sales('2025-07-01', '2025-07-03')),
  (SELECT total_revenue FROM public.get_report_sales_summary('2025-07-01', '2025-07-03')),
  'SUM(product_sales.revenue) reconciles exactly with sales_summary.total_revenue'
);

-- -----------------------------------------------------------------------------
-- 5. Asia/Jakarta (WIB) Timezone Boundaries & Trend Granularities (5 assertions)
-- -----------------------------------------------------------------------------

-- Single-day WIB boundary: Sale 1 (23:30 WIB Jul 1) included; Sale 2 (00:15 WIB Jul 2) excluded
SELECT is(
  (SELECT row(total_revenue, completed_transactions)::text FROM public.get_report_sales_summary('2025-07-01', '2025-07-01')),
  '(70000.00,1)',
  'WIB half-open boundary includes 23:30 WIB Jul 1 and excludes 00:15 WIB Jul 2'
);

-- Daily trend with zero-filled gap day (2025-07-03)
SELECT is(
  (
    SELECT string_agg(format('%s:%s:%s', bucket_date, revenue, transaction_count), '|' ORDER BY bucket_date)
    FROM public.get_report_sales_trend('2025-07-01', '2025-07-03', 'day')
  ),
  '2025-07-01:70000.00:1|2025-07-02:60000.00:1|2025-07-03:0.00:0',
  'daily sales trend groups by Asia/Jakarta date and zero-fills empty days'
);

-- Weekly trend with zero-filled gap week
SELECT is(
  (
    SELECT count(*)::integer
    FROM public.get_report_sales_trend('2025-07-01', '2025-07-15', 'week')
  ),
  3,
  'weekly sales trend returns 3 continuous ISO week buckets with gap-fill'
);

-- Monthly trend with zero-filled gap month (2025-08-01)
SELECT is(
  (
    SELECT string_agg(format('%s:%s', bucket_date, revenue), '|' ORDER BY bucket_date)
    FROM public.get_report_sales_trend('2025-07-01', '2025-09-15', 'month')
  ),
  '2025-07-01:130000.00|2025-08-01:0.00|2025-09-01:0.00',
  'monthly sales trend aggregates July and zero-fills August and September'
);

-- -----------------------------------------------------------------------------
-- 6. Inventory Summary & Ingredient Movement Summary (4 assertions)
-- -----------------------------------------------------------------------------

-- Inventory summary classifies our seeded low-stock & critical items and preserves per-unit items (no cross-unit qty sum)
SELECT is(
  (
    SELECT (
      (SELECT elem->>'stock_status' FROM jsonb_array_elements(ingredient_stock_items) AS elem WHERE elem->>'code' = 'P5-FLOUR') = 'normal'
      AND (SELECT elem->>'stock_status' FROM jsonb_array_elements(ingredient_stock_items) AS elem WHERE elem->>'code' = 'P5-MILK') = 'low'
      AND (SELECT elem->>'stock_status' FROM jsonb_array_elements(ingredient_stock_items) AS elem WHERE elem->>'code' = 'P5-EGG') = 'critical'
      AND (SELECT (elem->>'total_value')::numeric FROM jsonb_array_elements(product_stock_items) AS elem WHERE elem->>'code' = 'P5-BREAD') = 120000.00
    )
    FROM public.get_report_inventory_summary()
  ),
  true,
  'inventory summary classifies normal/low/critical stock and returns exact per-item valuations'
);

SELECT is(
  (
    SELECT (ingredient_inventory_valuation + product_inventory_valuation = total_inventory_valuation)
      AND ingredient_inventory_valuation >= 47500.00
      AND product_inventory_valuation >= 120000.00
    FROM public.get_report_inventory_summary()
  ),
  true,
  'inventory summary total_inventory_valuation equals ingredient + product valuation'
);

-- Movement summary returns all 4 movement types (including 0-event adjustment_in) with exact IDR values
SELECT is(
  (
    SELECT string_agg(format('%s:%s:%s:%s', movement_type, event_count, total_value_change, total_abs_value), '|' ORDER BY movement_type)
    FROM public.get_report_ingredient_movements_summary('2025-07-01', '2025-07-03')
  ),
  'stock_in:1:60000.00:60000.00|production_consumption:1:-20000.00:20000.00|adjustment_in:0:0.00:0.00|adjustment_out:1:-1500.00:1500.00',
  'ingredient movements summary aggregates all 4 types with exact IDR values and zero-fills unused types'
);

-- Empty movement range still returns all 4 types zero-filled
SELECT is(
  (
    SELECT count(*)::integer
    FROM public.get_report_ingredient_movements_summary('2024-01-01', '2024-01-31')
    WHERE event_count = 0 AND total_value_change = 0 AND total_abs_value = 0
  ),
  4,
  'empty ingredient movements date range returns 4 zero-filled movement types'
);

-- -----------------------------------------------------------------------------
-- 7. Production Summary, Trend & Consumption (5 assertions)
-- -----------------------------------------------------------------------------

SELECT is(
  (
    SELECT row(total_batches, total_units_produced, total_production_cost, average_unit_cost)::text
    FROM public.get_report_production_summary('2025-07-01', '2025-07-03')
  ),
  '(2,15,175000.00,11666.6667)',
  'production summary computes exact batches, units, cost, and weighted average unit cost'
);

SELECT is(
  (
    SELECT (elem->>'is_active')::boolean = false AND (elem->>'units_produced')::integer = 5
    FROM public.get_report_production_summary('2025-07-01', '2025-07-03') AS s
    CROSS JOIN LATERAL jsonb_array_elements(s.product_breakdown) AS elem
    WHERE elem->>'product_code' = 'P5-OLDCAKE'
  ),
  true,
  'production summary product_breakdown includes historical production of inactive product'
);

-- Production trend WIB grouping + gap-fill
SELECT is(
  (
    SELECT string_agg(format('%s:%s:%s:%s', bucket_date, batch_count, units_produced, production_cost), '|' ORDER BY bucket_date)
    FROM public.get_report_production_trend('2025-07-01', '2025-07-03', 'day')
  ),
  '2025-07-01:1:10:100000.00|2025-07-02:1:5:75000.00|2025-07-03:0:0:0.00',
  'daily production trend groups by Asia/Jakarta produced_at and zero-fills empty days'
);

-- Production consumption: authoritative from production_consumptions (NO double-counting with ingredient_movements!)
SELECT is(
  (
    SELECT row(base_unit, total_consumed_quantity, total_cost, production_batch_count)::text
    FROM public.get_report_production_consumption('2025-07-01', '2025-07-03')
    WHERE ingredient_code = 'P5-FLOUR'
  ),
  '(g,1500.000,30000.00,2)',
  'production consumption aggregates P5-FLOUR across 2 batches without double-counting ingredient_movements'
);

-- Production consumption respects produced_at WIB boundary (Jul 1 only = Batch 1 = 1000g flour, not 1500g)
SELECT is(
  (
    SELECT total_consumed_quantity
    FROM public.get_report_production_consumption('2025-07-01', '2025-07-01')
    WHERE ingredient_code = 'P5-FLOUR'
  ),
  1000.000::numeric(14, 3),
  'production consumption filters strictly by production_batches.produced_at in Asia/Jakarta WIB'
);

-- Production empty range zero-division safety
SELECT is(
  (
    SELECT row(total_batches, total_units_produced, total_production_cost, average_unit_cost, jsonb_array_length(product_breakdown))::text
    FROM public.get_report_production_summary('2024-01-01', '2024-01-31')
  ),
  '(0,0,0.00,0.0000,0)',
  'empty production date range returns exact zeros and empty product_breakdown array'
);

SELECT * FROM finish();

ROLLBACK;
