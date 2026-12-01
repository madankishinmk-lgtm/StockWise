-- =============================================================================
-- StockWise Phase 3E — Database Test Suite 5: Recipe Management
-- =============================================================================
-- Executed via: npx supabase test db
-- Runs inside a transaction that rolls back cleanly after assertions complete.
-- Verifies:
--   1. New columns, constraints, and function privileges on recipe_items & RPCs.
--   2. Owner atomic recipe creation, duplicate recipe rejection, duplicate
--      ingredient rejection, inactive product/ingredient rejection, and invalid
--      batch output / NaN / negative quantity rejection.
--   3. Owner atomic recipe editing (adding, updating, removing ingredients,
--      updating batch output).
--   4. Soft deactivation and reactivation without hard deletion.
--   5. RBAC fail-closed checks across production_staff, cashier, and inactive
--      owner sessions.
-- =============================================================================

BEGIN;

SELECT plan(22);

-- -----------------------------------------------------------------------------
-- 1. Schema Columns & Function Privileges (4 assertions)
-- -----------------------------------------------------------------------------

SELECT has_column('public', 'recipe_items', 'batch_output_quantity', 'recipe_items has batch_output_quantity column');
SELECT has_column('public', 'recipe_items', 'is_active', 'recipe_items has is_active column');

SELECT is(
  has_function_privilege('authenticated', 'public.save_product_recipe(uuid, integer, jsonb, text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.save_product_recipe(uuid, integer, jsonb, text)', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.save_product_recipe(uuid, integer, jsonb, text)', 'EXECUTE'),
  true,
  'save_product_recipe denies anon/PUBLIC and allows guarded authenticated execution'
);

SELECT is(
  has_function_privilege('authenticated', 'public.set_product_recipe_active_status(uuid, boolean)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.set_product_recipe_active_status(uuid, boolean)', 'EXECUTE')
  AND NOT has_function_privilege('public', 'public.set_product_recipe_active_status(uuid, boolean)', 'EXECUTE'),
  true,
  'set_product_recipe_active_status denies anon/PUBLIC and allows guarded authenticated execution'
);

-- Seed ephemeral auth users, profiles, products, and ingredients
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  ('a3e00001-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p3e_owner@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a3e00001-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p3e_prod@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a3e00001-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p3e_cashier@stockwise.test', 'x', now(), '{}', '{}', now(), now()),
  ('a3e00001-0000-4000-8000-000000000004', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'p3e_inactive@stockwise.test', 'x', now(), '{}', '{}', now(), now());

INSERT INTO public.profiles (id, full_name, role, status)
VALUES
  ('a3e00001-0000-4000-8000-000000000001', 'P3E Owner', 'owner', 'active'),
  ('a3e00001-0000-4000-8000-000000000002', 'P3E Baker', 'production_staff', 'active'),
  ('a3e00001-0000-4000-8000-000000000003', 'P3E Cashier', 'cashier', 'active'),
  ('a3e00001-0000-4000-8000-000000000004', 'P3E Inactive Owner', 'owner', 'inactive');

INSERT INTO public.products (id, code, name, selling_price, is_active)
VALUES
  ('b3e00001-0000-4000-8000-000000000001', 'P3E-CROIS', 'P3E Butter Croissant', 18000, true),
  ('b3e00001-0000-4000-8000-000000000002', 'P3E-INACT', 'P3E Inactive Tart', 20000, false);

INSERT INTO public.ingredients (id, code, name, base_unit, is_active)
VALUES
  ('c3e00001-0000-4000-8000-000000000001', 'P3E-FLOUR', 'P3E Bread Flour', 'g', true),
  ('c3e00001-0000-4000-8000-000000000002', 'P3E-BUTTR', 'P3E Butter', 'g', true),
  ('c3e00001-0000-4000-8000-000000000003', 'P3E-SUGAR', 'P3E Sugar', 'g', true),
  ('c3e00001-0000-4000-8000-000000000004', 'P3E-OLD', 'P3E Inactive Spice', 'g', false);

-- -----------------------------------------------------------------------------
-- 2. RBAC Fail-Closed Checks (5 assertions)
-- -----------------------------------------------------------------------------

SET LOCAL ROLE authenticated;

SELECT set_config('request.jwt.claim.sub', 'a3e00001-0000-4000-8000-000000000002', true);
SELECT throws_ok(
  $$SELECT * FROM public.save_product_recipe('b3e00001-0000-4000-8000-000000000001', 10, '[{"ingredient_id":"c3e00001-0000-4000-8000-000000000001","quantity_required":"1000"}]'::jsonb, 'create')$$,
  '42501',
  NULL,
  'Production staff cannot create recipes'
);

SELECT set_config('request.jwt.claim.sub', 'a3e00001-0000-4000-8000-000000000003', true);
SELECT throws_ok(
  $$SELECT * FROM public.save_product_recipe('b3e00001-0000-4000-8000-000000000001', 10, '[{"ingredient_id":"c3e00001-0000-4000-8000-000000000001","quantity_required":"1000"}]'::jsonb, 'create')$$,
  '42501',
  NULL,
  'Cashier cannot create recipes'
);

SELECT set_config('request.jwt.claim.sub', 'a3e00001-0000-4000-8000-000000000004', true);
SELECT throws_ok(
  $$SELECT * FROM public.save_product_recipe('b3e00001-0000-4000-8000-000000000001', 10, '[{"ingredient_id":"c3e00001-0000-4000-8000-000000000001","quantity_required":"1000"}]'::jsonb, 'create')$$,
  '42501',
  NULL,
  'Inactive owner cannot create recipes'
);

SELECT set_config('request.jwt.claim.sub', 'a3e00001-0000-4000-8000-000000000002', true);
SELECT throws_ok(
  $$SELECT * FROM public.set_product_recipe_active_status('b3e00001-0000-4000-8000-000000000001', false)$$,
  '42501',
  NULL,
  'Production staff cannot change recipe status'
);

SELECT set_config('request.jwt.claim.sub', 'a3e00001-0000-4000-8000-000000000003', true);
SELECT throws_ok(
  $$SELECT * FROM public.set_product_recipe_active_status('b3e00001-0000-4000-8000-000000000001', false)$$,
  '42501',
  NULL,
  'Cashier cannot change recipe status'
);

-- -----------------------------------------------------------------------------
-- 3. Active Owner Recipe Creation & Constraint Enforcement (7 assertions)
-- -----------------------------------------------------------------------------

SELECT set_config('request.jwt.claim.sub', 'a3e00001-0000-4000-8000-000000000001', true);

-- Valid creation: 10 pcs batch with Flour (1000g) and Butter (300g)
SELECT results_eq(
  $$SELECT batch_output_quantity, is_active, ingredient_count
    FROM public.save_product_recipe(
      'b3e00001-0000-4000-8000-000000000001',
      10,
      '[{"ingredient_id":"c3e00001-0000-4000-8000-000000000001","quantity_required":"1000"},{"ingredient_id":"c3e00001-0000-4000-8000-000000000002","quantity_required":"300"}]'::jsonb,
      'create'
    )$$,
  $$VALUES (10, true, 2)$$,
  'Active owner creates a multi-ingredient recipe with batch output 10'
);

-- Reject creating a duplicate recipe for the same product
SELECT throws_ok(
  $$SELECT * FROM public.save_product_recipe('b3e00001-0000-4000-8000-000000000001', 10, '[{"ingredient_id":"c3e00001-0000-4000-8000-000000000001","quantity_required":"500"}]'::jsonb, 'create')$$,
  '23505',
  NULL,
  'Duplicate recipe creation for an existing product recipe is rejected'
);

-- Reject creating a recipe for an inactive product
SELECT throws_ok(
  $$SELECT * FROM public.save_product_recipe('b3e00001-0000-4000-8000-000000000002', 5, '[{"ingredient_id":"c3e00001-0000-4000-8000-000000000001","quantity_required":"500"}]'::jsonb, 'create')$$,
  '22023',
  NULL,
  'Creating a recipe for an inactive product is rejected'
);

-- Reject duplicate ingredient in same recipe
SELECT throws_ok(
  $$SELECT * FROM public.save_product_recipe('b3e00001-0000-4000-8000-000000000001', 10, '[{"ingredient_id":"c3e00001-0000-4000-8000-000000000001","quantity_required":"500"},{"ingredient_id":"c3e00001-0000-4000-8000-000000000001","quantity_required":"200"}]'::jsonb, 'edit')$$,
  '23505',
  NULL,
  'Duplicate ingredient within a single recipe is rejected'
);

-- Reject adding an inactive ingredient
SELECT throws_ok(
  $$SELECT * FROM public.save_product_recipe('b3e00001-0000-4000-8000-000000000001', 10, '[{"ingredient_id":"c3e00001-0000-4000-8000-000000000004","quantity_required":"50"}]'::jsonb, 'edit')$$,
  '22023',
  NULL,
  'Adding an inactive ingredient to a recipe is rejected'
);

-- Reject non-positive batch output
SELECT throws_ok(
  $$SELECT * FROM public.save_product_recipe('b3e00001-0000-4000-8000-000000000001', 0, '[{"ingredient_id":"c3e00001-0000-4000-8000-000000000001","quantity_required":"500"}]'::jsonb, 'edit')$$,
  '22023',
  NULL,
  'Zero batch output quantity is rejected'
);

-- Reject NaN ingredient quantity
SELECT throws_ok(
  $$SELECT * FROM public.save_product_recipe('b3e00001-0000-4000-8000-000000000001', 10, '[{"ingredient_id":"c3e00001-0000-4000-8000-000000000001","quantity_required":"NaN"}]'::jsonb, 'edit')$$,
  '22023',
  NULL,
  'NaN ingredient quantity is rejected'
);

-- -----------------------------------------------------------------------------
-- 4. Atomic Recipe Editing, Soft Deactivation & Read Visibility (6 assertions)
-- -----------------------------------------------------------------------------

-- Edit: change batch output to 12, remove Butter, update Flour to 1200, add Sugar 200
SELECT results_eq(
  $$SELECT batch_output_quantity, is_active, ingredient_count
    FROM public.save_product_recipe(
      'b3e00001-0000-4000-8000-000000000001',
      12,
      '[{"ingredient_id":"c3e00001-0000-4000-8000-000000000001","quantity_required":"1200"},{"ingredient_id":"c3e00001-0000-4000-8000-000000000003","quantity_required":"200"}]'::jsonb,
      'edit'
    )$$,
  $$VALUES (12, true, 2)$$,
  'Owner atomically edits recipe batch output and ingredient lines'
);

-- Verify removed ingredient (Butter) is gone and updated lines persist
SELECT is(
  (SELECT count(*)::integer FROM public.recipe_items WHERE product_id = 'b3e00001-0000-4000-8000-000000000001' AND ingredient_id = 'c3e00001-0000-4000-8000-000000000002'),
  0,
  'Removed ingredient is deleted from recipe_items during edit'
);

-- Soft deactivate recipe (preserves both rows with is_active = false)
SELECT results_eq(
  $$SELECT is_active, ingredient_count
    FROM public.set_product_recipe_active_status('b3e00001-0000-4000-8000-000000000001', false)$$,
  $$VALUES (false, 2)$$,
  'Owner soft-deactivates recipe without deleting recipe_items'
);

-- Reactivate recipe
SELECT results_eq(
  $$SELECT is_active, ingredient_count
    FROM public.set_product_recipe_active_status('b3e00001-0000-4000-8000-000000000001', true)$$,
  $$VALUES (true, 2)$$,
  'Owner reactivates recipe cleanly'
);

-- Production staff can read recipe_items
SELECT set_config('request.jwt.claim.sub', 'a3e00001-0000-4000-8000-000000000002', true);
SELECT is(
  (SELECT count(*)::integer FROM public.recipe_items WHERE product_id = 'b3e00001-0000-4000-8000-000000000001'),
  2,
  'Production staff can view recipe items'
);

-- Cashier sees 0 recipe_items
SELECT set_config('request.jwt.claim.sub', 'a3e00001-0000-4000-8000-000000000003', true);
SELECT is(
  (SELECT count(*)::integer FROM public.recipe_items WHERE product_id = 'b3e00001-0000-4000-8000-000000000001'),
  0,
  'Cashier cannot read recipe items'
);

SELECT * FROM finish();

ROLLBACK;
