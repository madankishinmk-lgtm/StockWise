-- =============================================================================
-- StockWise Phase 2A — Database Test Suite 3: Function Privileges & Auth Matrix
-- =============================================================================
-- Executed via: npx supabase test db
-- Runs inside a transaction that rolls back cleanly after assertions complete.
-- Verifies:
--   1. Catalog EXECUTE privileges and search_path hardening on all SECURITY
--      DEFINER functions in `public`.
--   2. Runtime fail-closed behavior of all 4 role helpers and all 8 owner-only
--      financial accessor functions across anon, orphan (no profile), inactive
--      owner, cashier, production_staff, and active owner sessions.
--   3. Preservation of application RLS policies and conditional verification
--      of Supabase-managed `public.rls_auto_enable()` (explicitly skipped when
--      absent in local Supabase).
-- =============================================================================

BEGIN;

SELECT plan(83);

-- -----------------------------------------------------------------------------
-- 1. Catalog Privileges & search_path Hardening (18 assertions)
-- -----------------------------------------------------------------------------

-- Every StockWise SECURITY DEFINER function in public sets explicit search_path=""
SELECT is(
  (
    SELECT count(*)::integer
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = true
      AND p.proname <> 'rls_auto_enable'
      AND NOT COALESCE(p.proconfig @> ARRAY['search_path=""']::text[], false)
  ),
  0,
  'All StockWise SECURITY DEFINER functions in public explicitly enforce search_path=""'
);

-- Zero SECURITY DEFINER functions in public grant EXECUTE to PUBLIC
SELECT is(
  (
    SELECT count(*)::integer
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = true
      AND has_function_privilege('public', p.oid, 'EXECUTE')
  ),
  0,
  'Zero SECURITY DEFINER functions in public grant EXECUTE to PUBLIC'
);

-- Zero SECURITY DEFINER functions in public grant EXECUTE to anon
SELECT is(
  (
    SELECT count(*)::integer
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = true
      AND has_function_privilege('anon', p.oid, 'EXECUTE')
  ),
  0,
  'Zero SECURITY DEFINER functions in public grant EXECUTE to anon'
);

-- 3 trigger-internal SECURITY DEFINER functions deny EXECUTE to authenticated
SELECT is(has_function_privilege('authenticated', 'public.init_ingredient_stock_balance()', 'EXECUTE'), false, 'authenticated cannot execute trigger function init_ingredient_stock_balance()');
SELECT is(has_function_privilege('authenticated', 'public.init_product_stock_balance()', 'EXECUTE'), false, 'authenticated cannot execute trigger function init_product_stock_balance()');
SELECT is(has_function_privilege('authenticated', 'public.guard_ingredient_base_unit_change()', 'EXECUTE'), false, 'authenticated cannot execute trigger function guard_ingredient_base_unit_change()');

-- 4 role authorization helpers are callable by authenticated (for RLS) and denied to anon/PUBLIC
SELECT is(
  has_function_privilege('authenticated', 'public.get_active_user_role()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.get_active_user_role()', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.get_active_user_role()', 'EXECUTE'),
  true,
  'get_active_user_role() grants EXECUTE to authenticated and denies anon/PUBLIC'
);

SELECT is(
  has_function_privilege('authenticated', 'public.is_active_user()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.is_active_user()', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.is_active_user()', 'EXECUTE'),
  true,
  'is_active_user() grants EXECUTE to authenticated and denies anon/PUBLIC'
);

SELECT is(
  has_function_privilege('authenticated', 'public.has_active_role(public.user_role[])', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.has_active_role(public.user_role[])', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.has_active_role(public.user_role[])', 'EXECUTE'),
  true,
  'has_active_role(user_role[]) grants EXECUTE to authenticated and denies anon/PUBLIC'
);

SELECT is(
  has_function_privilege('authenticated', 'public.is_active_owner()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.is_active_owner()', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.is_active_owner()', 'EXECUTE'),
  true,
  'is_active_owner() grants EXECUTE to authenticated and denies anon/PUBLIC'
);

-- 8 owner-only financial functions grant EXECUTE to authenticated (guarded internally) and deny anon/PUBLIC
SELECT is(
  has_function_privilege('authenticated', 'public.get_owner_ingredient_stock_balances()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.get_owner_ingredient_stock_balances()', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.get_owner_ingredient_stock_balances()', 'EXECUTE'),
  true,
  'get_owner_ingredient_stock_balances() denies anon/PUBLIC and allows guarded authenticated execution'
);

SELECT is(
  has_function_privilege('authenticated', 'public.get_owner_product_stock_balances()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.get_owner_product_stock_balances()', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.get_owner_product_stock_balances()', 'EXECUTE'),
  true,
  'get_owner_product_stock_balances() denies anon/PUBLIC and allows guarded authenticated execution'
);

SELECT is(
  has_function_privilege('authenticated', 'public.get_owner_ingredient_movements()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.get_owner_ingredient_movements()', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.get_owner_ingredient_movements()', 'EXECUTE'),
  true,
  'get_owner_ingredient_movements() denies anon/PUBLIC and allows guarded authenticated execution'
);

SELECT is(
  has_function_privilege('authenticated', 'public.get_owner_product_movements()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.get_owner_product_movements()', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.get_owner_product_movements()', 'EXECUTE'),
  true,
  'get_owner_product_movements() denies anon/PUBLIC and allows guarded authenticated execution'
);

SELECT is(
  has_function_privilege('authenticated', 'public.get_owner_production_batches()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.get_owner_production_batches()', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.get_owner_production_batches()', 'EXECUTE'),
  true,
  'get_owner_production_batches() denies anon/PUBLIC and allows guarded authenticated execution'
);

SELECT is(
  has_function_privilege('authenticated', 'public.get_owner_production_consumptions()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.get_owner_production_consumptions()', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.get_owner_production_consumptions()', 'EXECUTE'),
  true,
  'get_owner_production_consumptions() denies anon/PUBLIC and allows guarded authenticated execution'
);

SELECT is(
  has_function_privilege('authenticated', 'public.get_owner_sales()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.get_owner_sales()', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.get_owner_sales()', 'EXECUTE'),
  true,
  'get_owner_sales() denies anon/PUBLIC and allows guarded authenticated execution'
);

SELECT is(
  has_function_privilege('authenticated', 'public.get_owner_sale_items()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.get_owner_sale_items()', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.get_owner_sale_items()', 'EXECUTE'),
  true,
  'get_owner_sale_items() denies anon/PUBLIC and allows guarded authenticated execution'
);

-- -----------------------------------------------------------------------------
-- Isolated Fixture Setup for Runtime Function Authorization Tests
-- -----------------------------------------------------------------------------

INSERT INTO auth.users (id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('f0000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'fn-owner@stockwise.test', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('f0000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'fn-prod@stockwise.test', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('f0000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'fn-cashier@stockwise.test', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('f0000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'fn-inactive@stockwise.test', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('f0000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'fn-noprofile@stockwise.test', '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now());

INSERT INTO public.profiles (id, full_name, role, status)
VALUES
  ('f0000000-0000-4000-8000-000000000001', 'Fn Owner', 'owner', 'active'),
  ('f0000000-0000-4000-8000-000000000002', 'Fn Production', 'production_staff', 'active'),
  ('f0000000-0000-4000-8000-000000000003', 'Fn Cashier', 'cashier', 'active'),
  ('f0000000-0000-4000-8000-000000000004', 'Fn Inactive Owner', 'owner', 'inactive');

-- -----------------------------------------------------------------------------
-- 2. Anonymous Runtime Execution Denied on All 12 Functions (12 assertions)
-- -----------------------------------------------------------------------------

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{}', true);

SELECT throws_ok($$ SELECT public.get_active_user_role(); $$, '42501', NULL, 'anon cannot execute get_active_user_role()');
SELECT throws_ok($$ SELECT public.is_active_user(); $$, '42501', NULL, 'anon cannot execute is_active_user()');
SELECT throws_ok($$ SELECT public.has_active_role(ARRAY['owner']::public.user_role[]); $$, '42501', NULL, 'anon cannot execute has_active_role()');
SELECT throws_ok($$ SELECT public.is_active_owner(); $$, '42501', NULL, 'anon cannot execute is_active_owner()');

SELECT throws_ok($$ SELECT * FROM public.get_owner_ingredient_stock_balances(); $$, '42501', NULL, 'anon cannot execute get_owner_ingredient_stock_balances()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_product_stock_balances(); $$, '42501', NULL, 'anon cannot execute get_owner_product_stock_balances()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_ingredient_movements(); $$, '42501', NULL, 'anon cannot execute get_owner_ingredient_movements()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_product_movements(); $$, '42501', NULL, 'anon cannot execute get_owner_product_movements()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_production_batches(); $$, '42501', NULL, 'anon cannot execute get_owner_production_batches()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_production_consumptions(); $$, '42501', NULL, 'anon cannot execute get_owner_production_consumptions()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_sales(); $$, '42501', NULL, 'anon cannot execute get_owner_sales()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_sale_items(); $$, '42501', NULL, 'anon cannot execute get_owner_sale_items()');

-- -----------------------------------------------------------------------------
-- 3. Missing-Profile Authenticated User Fails Closed on All 12 Functions (12 assertions)
-- -----------------------------------------------------------------------------

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000005","role":"authenticated"}', true);

SELECT is(public.get_active_user_role(), NULL, 'Missing-profile user receives NULL from get_active_user_role()');
SELECT is(public.is_active_user(), false, 'Missing-profile user receives false from is_active_user()');
SELECT is(public.is_active_owner(), false, 'Missing-profile user receives false from is_active_owner()');
SELECT is(public.has_active_role(ARRAY['owner', 'production_staff', 'cashier']::public.user_role[]), false, 'Missing-profile user receives false from has_active_role()');

SELECT throws_ok($$ SELECT * FROM public.get_owner_ingredient_stock_balances(); $$, '42501', NULL, 'Missing-profile user denied get_owner_ingredient_stock_balances()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_product_stock_balances(); $$, '42501', NULL, 'Missing-profile user denied get_owner_product_stock_balances()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_ingredient_movements(); $$, '42501', NULL, 'Missing-profile user denied get_owner_ingredient_movements()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_product_movements(); $$, '42501', NULL, 'Missing-profile user denied get_owner_product_movements()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_production_batches(); $$, '42501', NULL, 'Missing-profile user denied get_owner_production_batches()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_production_consumptions(); $$, '42501', NULL, 'Missing-profile user denied get_owner_production_consumptions()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_sales(); $$, '42501', NULL, 'Missing-profile user denied get_owner_sales()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_sale_items(); $$, '42501', NULL, 'Missing-profile user denied get_owner_sale_items()');

-- -----------------------------------------------------------------------------
-- 4. Inactive Owner Fails Closed on All Financial Functions (10 assertions)
-- -----------------------------------------------------------------------------

SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000004","role":"authenticated"}', true);

SELECT is(public.get_active_user_role(), NULL, 'Inactive owner receives NULL from get_active_user_role()');
SELECT is(public.is_active_owner(), false, 'Inactive owner receives false from is_active_owner()');

SELECT throws_ok($$ SELECT * FROM public.get_owner_ingredient_stock_balances(); $$, '42501', NULL, 'Inactive owner denied get_owner_ingredient_stock_balances()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_product_stock_balances(); $$, '42501', NULL, 'Inactive owner denied get_owner_product_stock_balances()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_ingredient_movements(); $$, '42501', NULL, 'Inactive owner denied get_owner_ingredient_movements()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_product_movements(); $$, '42501', NULL, 'Inactive owner denied get_owner_product_movements()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_production_batches(); $$, '42501', NULL, 'Inactive owner denied get_owner_production_batches()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_production_consumptions(); $$, '42501', NULL, 'Inactive owner denied get_owner_production_consumptions()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_sales(); $$, '42501', NULL, 'Inactive owner denied get_owner_sales()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_sale_items(); $$, '42501', NULL, 'Inactive owner denied get_owner_sale_items()');

-- -----------------------------------------------------------------------------
-- 5. Active Cashier Denied All 8 Owner Financial Functions (8 assertions)
-- -----------------------------------------------------------------------------

SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000003","role":"authenticated"}', true);

SELECT throws_ok($$ SELECT * FROM public.get_owner_ingredient_stock_balances(); $$, '42501', NULL, 'Cashier denied get_owner_ingredient_stock_balances()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_product_stock_balances(); $$, '42501', NULL, 'Cashier denied get_owner_product_stock_balances()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_ingredient_movements(); $$, '42501', NULL, 'Cashier denied get_owner_ingredient_movements()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_product_movements(); $$, '42501', NULL, 'Cashier denied get_owner_product_movements()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_production_batches(); $$, '42501', NULL, 'Cashier denied get_owner_production_batches()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_production_consumptions(); $$, '42501', NULL, 'Cashier denied get_owner_production_consumptions()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_sales(); $$, '42501', NULL, 'Cashier denied get_owner_sales()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_sale_items(); $$, '42501', NULL, 'Cashier denied get_owner_sale_items()');

-- -----------------------------------------------------------------------------
-- 6. Active Production Staff Denied All 8 Owner Financial Functions (8 assertions)
-- -----------------------------------------------------------------------------

SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

SELECT throws_ok($$ SELECT * FROM public.get_owner_ingredient_stock_balances(); $$, '42501', NULL, 'Production staff denied get_owner_ingredient_stock_balances()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_product_stock_balances(); $$, '42501', NULL, 'Production staff denied get_owner_product_stock_balances()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_ingredient_movements(); $$, '42501', NULL, 'Production staff denied get_owner_ingredient_movements()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_product_movements(); $$, '42501', NULL, 'Production staff denied get_owner_product_movements()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_production_batches(); $$, '42501', NULL, 'Production staff denied get_owner_production_batches()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_production_consumptions(); $$, '42501', NULL, 'Production staff denied get_owner_production_consumptions()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_sales(); $$, '42501', NULL, 'Production staff denied get_owner_sales()');
SELECT throws_ok($$ SELECT * FROM public.get_owner_sale_items(); $$, '42501', NULL, 'Production staff denied get_owner_sale_items()');

-- -----------------------------------------------------------------------------
-- 7. Active Owner Authorized Across All 8 Financial Functions (10 assertions)
-- -----------------------------------------------------------------------------

SELECT set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

SELECT is(public.get_active_user_role(), 'owner'::public.user_role, 'Active owner resolves to role owner');
SELECT is(public.is_active_owner(), true, 'Active owner resolves true from is_active_owner()');

SELECT lives_ok($$ SELECT * FROM public.get_owner_ingredient_stock_balances(); $$, 'Active owner can execute get_owner_ingredient_stock_balances()');
SELECT lives_ok($$ SELECT * FROM public.get_owner_product_stock_balances(); $$, 'Active owner can execute get_owner_product_stock_balances()');
SELECT lives_ok($$ SELECT * FROM public.get_owner_ingredient_movements(); $$, 'Active owner can execute get_owner_ingredient_movements()');
SELECT lives_ok($$ SELECT * FROM public.get_owner_product_movements(); $$, 'Active owner can execute get_owner_product_movements()');
SELECT lives_ok($$ SELECT * FROM public.get_owner_production_batches(); $$, 'Active owner can execute get_owner_production_batches()');
SELECT lives_ok($$ SELECT * FROM public.get_owner_production_consumptions(); $$, 'Active owner can execute get_owner_production_consumptions()');
SELECT lives_ok($$ SELECT * FROM public.get_owner_sales(); $$, 'Active owner can execute get_owner_sales()');
SELECT lives_ok($$ SELECT * FROM public.get_owner_sale_items(); $$, 'Active owner can execute get_owner_sale_items()');

-- -----------------------------------------------------------------------------
-- 8. RLS Policy Preservation & Conditional public.rls_auto_enable() Verification (5 assertions)
-- -----------------------------------------------------------------------------

RESET ROLE;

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
  'All 12 application tables retain RLS enabled after Migration 5'
);

SELECT is(
  (
    SELECT count(DISTINCT tablename)::integer
    FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
  ),
  12,
  'All 12 application tables retain active RLS policies after Migration 5'
);

CREATE FUNCTION pg_temp.verify_rls_auto_enable()
RETURNS SETOF text
LANGUAGE plpgsql
AS $$
DECLARE
  v_func_oid oid;
  v_rls_enabled boolean;
BEGIN
  SELECT p.oid
  INTO v_func_oid
  FROM pg_catalog.pg_proc AS p
  JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'rls_auto_enable'
    AND p.pronargs = 0
    AND p.prorettype = 'pg_catalog.event_trigger'::regtype;

  IF v_func_oid IS NULL THEN
    RETURN NEXT skip(
      'Supabase-managed public.rls_auto_enable() event trigger function is absent in local Supabase environment',
      3
    );
    RETURN;
  END IF;

  RETURN NEXT ok(
    NOT has_function_privilege('public', v_func_oid, 'EXECUTE')
    AND NOT has_function_privilege('anon', v_func_oid, 'EXECUTE'),
    'public.rls_auto_enable() denies EXECUTE to PUBLIC and anon'
  );

  RETURN NEXT ok(
    NOT has_function_privilege('authenticated', v_func_oid, 'EXECUTE'),
    'public.rls_auto_enable() denies EXECUTE to authenticated'
  );

  CREATE TABLE public._pgtap_rls_auto_enable_probe (id integer PRIMARY KEY);

  SELECT c.relrowsecurity
  INTO v_rls_enabled
  FROM pg_catalog.pg_class AS c
  JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname = '_pgtap_rls_auto_enable_probe';

  RETURN NEXT ok(
    COALESCE(v_rls_enabled, false),
    'Automatic RLS activation still enables RLS on newly created tables'
  );
END;
$$;

SELECT * FROM pg_temp.verify_rls_auto_enable();

SELECT * FROM finish();

ROLLBACK;
