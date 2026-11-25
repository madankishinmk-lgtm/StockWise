-- =============================================================================
-- StockWise Phase 2A — Migration 3: Security Helpers, RLS, Grants & Views
-- =============================================================================
-- Security Architecture:
--   1. Explicit REVOKE ALL from PUBLIC and anon across all 12 application tables.
--   2. Explicit ENABLE ROW LEVEL SECURITY on all 12 application tables.
--   3. Non-recursive SECURITY DEFINER role helpers (search_path = '') reading
--      authoritative role and active status from public.profiles.
--   4. Profile privilege-escalation guard trigger blocking client changes to
--      role, status, or id.
--   5. Least-privilege explicit GRANTs for `authenticated` — revoking all
--      sensitive financial/costing columns at the PostgreSQL column-privilege
--      layer so cashiers and production staff can NEVER read costs, COGS, or
--      inventory valuations even via direct PostgREST queries.
--   6. Operational views using `security_invoker = true` (zero security_definer
--      views) exposing safe operational columns with full RLS enforcement.
--   7. Owner-only SECURITY DEFINER accessor functions (`search_path = ''`)
--      enforcing `public.is_active_owner()` to expose financial valuation,
--      costing, COGS, and estimated gross profit data exclusively to active owners.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Baseline Privilege Hardening (Deny by Default)
-- -----------------------------------------------------------------------------

REVOKE ALL ON TABLE
  public.profiles,
  public.ingredients,
  public.products,
  public.recipe_items,
  public.ingredient_stock_balances,
  public.product_stock_balances,
  public.ingredient_movements,
  public.product_movements,
  public.production_batches,
  public.production_consumptions,
  public.sales,
  public.sale_items
FROM PUBLIC, anon, authenticated;

-- Service role retains administrative access for server-side workflows and migrations
GRANT ALL ON TABLE
  public.profiles,
  public.ingredients,
  public.products,
  public.recipe_items,
  public.ingredient_stock_balances,
  public.product_stock_balances,
  public.ingredient_movements,
  public.product_movements,
  public.production_batches,
  public.production_consumptions,
  public.sales,
  public.sale_items
TO service_role;

-- -----------------------------------------------------------------------------
-- 2. Enable Row Level Security Explicitly on All 12 Application Tables
-- -----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recipe_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingredient_stock_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_stock_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ingredient_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.production_consumptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 3. Non-Recursive SECURITY DEFINER Role Helper Functions
-- -----------------------------------------------------------------------------
-- Justification for SECURITY DEFINER:
--   Evaluating RBAC policies on `public.profiles` (and all dependent tables)
--   must inspect `public.profiles` for the authenticated user without triggering
--   recursive RLS evaluation (PostgreSQL error 42P17). Each function uses
--   `SET search_path = ''`, fully qualified identifiers, read-only `STABLE`
--   semantics, and explicit REVOKE FROM PUBLIC/anon.

CREATE OR REPLACE FUNCTION public.get_active_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.role
  FROM public.profiles AS p
  WHERE p.id = auth.uid()
    AND p.status = 'active'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.get_active_user_role() IS NOT NULL;
$$;

CREATE OR REPLACE FUNCTION public.has_active_role(allowed_roles public.user_role[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(public.get_active_user_role() = ANY(allowed_roles), false);
$$;

CREATE OR REPLACE FUNCTION public.is_active_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(public.get_active_user_role() = 'owner'::public.user_role, false);
$$;

REVOKE ALL ON FUNCTION public.get_active_user_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_active_user() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_active_role(public.user_role[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_active_owner() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_active_user_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_active_user() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_active_role(public.user_role[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_active_owner() TO authenticated, service_role;

COMMENT ON FUNCTION public.get_active_user_role() IS 'Returns the authoritative user_role of auth.uid() only when profile status is active; otherwise NULL.';
COMMENT ON FUNCTION public.is_active_user() IS 'Returns true iff auth.uid() maps to an active row in public.profiles.';
COMMENT ON FUNCTION public.has_active_role(public.user_role[]) IS 'Returns true iff auth.uid() is an active user whose role is in allowed_roles.';
COMMENT ON FUNCTION public.is_active_owner() IS 'Returns true iff auth.uid() is an active user with role owner.';

-- -----------------------------------------------------------------------------
-- 4. Profile Privilege-Escalation Guard Trigger
-- -----------------------------------------------------------------------------
-- Defense-in-depth: even if column grants were ever widened, authenticated
-- sessions can never alter profile id, role, or account status.

CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.role IS DISTINCT FROM OLD.role
       OR NEW.status IS DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Unauthorized modification of protected profile attributes (id, role, status).'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_profile_sensitive_columns() FROM PUBLIC, anon, authenticated;

COMMENT ON FUNCTION public.guard_profile_sensitive_columns() IS 'Defense-in-depth trigger preventing authenticated/anon sessions from modifying profile id, role, or status.';

CREATE TRIGGER trg_profiles_guard_sensitive_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_sensitive_columns();

-- -----------------------------------------------------------------------------
-- 5. Explicit Least-Privilege Grants for `authenticated`
-- -----------------------------------------------------------------------------

-- Table 1: profiles
-- Read own active profile (or all for owner via RLS); update only full_name on own active profile.
-- No INSERT (no public self-registration) and no DELETE.
GRANT SELECT (id, full_name, role, status, created_at, updated_at)
  ON public.profiles TO authenticated;
GRANT UPDATE (full_name)
  ON public.profiles TO authenticated;

-- Table 2: ingredients
-- Active owners can read, insert, and update (soft-deactivate via is_active); no DELETE.
-- Active production staff can read via RLS; cashiers denied by RLS.
GRANT SELECT, INSERT, UPDATE
  ON public.ingredients TO authenticated;

-- Table 3: products
-- Active owners can read, insert, and update (soft-deactivate via is_active); no DELETE.
-- Active production staff can read; active cashiers can read active products via RLS.
GRANT SELECT, INSERT, UPDATE
  ON public.products TO authenticated;

-- Table 4: recipe_items
-- Active owners can manage recipes (SELECT, INSERT, UPDATE, DELETE).
-- Active production staff can read via RLS; cashiers denied by RLS.
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.recipe_items TO authenticated;

-- Table 5: ingredient_stock_balances
-- Operational quantity columns only! `total_value` is intentionally NOT granted.
-- Direct INSERT/UPDATE/DELETE denied (managed only by init trigger & future Phase 3 RPCs).
GRANT SELECT (ingredient_id, quantity_on_hand, updated_at)
  ON public.ingredient_stock_balances TO authenticated;

-- Table 6: product_stock_balances
-- Operational quantity columns only! `total_value` is intentionally NOT granted.
-- Direct INSERT/UPDATE/DELETE denied (managed only by init trigger & future Phase 3 RPCs).
GRANT SELECT (product_id, quantity_on_hand, updated_at)
  ON public.product_stock_balances TO authenticated;

-- Table 7: ingredient_movements
-- Operational movement columns only! Financial columns (`unit_cost_snapshot`,
-- `value_change`, `value_before`, `value_after`) are intentionally NOT granted.
-- Direct INSERT/UPDATE/DELETE denied (append-only via future Phase 3 RPCs).
GRANT SELECT (
  id,
  ingredient_id,
  movement_type,
  quantity_change,
  quantity_before,
  quantity_after,
  reference_type,
  reference_id,
  performed_by,
  notes,
  moved_at
) ON public.ingredient_movements TO authenticated;

-- Table 8: product_movements
-- Operational movement columns only! Financial columns (`unit_cost_snapshot`,
-- `value_change`, `value_before`, `value_after`) are intentionally NOT granted.
-- Direct INSERT/UPDATE/DELETE denied (append-only via future Phase 3 RPCs).
GRANT SELECT (
  id,
  product_id,
  movement_type,
  quantity_change,
  quantity_before,
  quantity_after,
  reference_type,
  reference_id,
  performed_by,
  notes,
  moved_at
) ON public.product_movements TO authenticated;

-- Table 9: production_batches
-- Operational production columns only! Financial columns (`total_ingredient_cost`,
-- `unit_cost_snapshot`) are intentionally NOT granted.
-- Direct INSERT/UPDATE/DELETE denied (managed only by future confirm_production RPC).
GRANT SELECT (
  id,
  reference_code,
  product_id,
  quantity_produced,
  produced_by,
  notes,
  idempotency_key,
  produced_at
) ON public.production_batches TO authenticated;

-- Table 10: production_consumptions
-- Operational consumption columns only! Financial columns (`unit_cost_snapshot`,
-- `total_cost`) are intentionally NOT granted.
-- Direct INSERT/UPDATE/DELETE denied (managed only by future confirm_production RPC).
GRANT SELECT (
  id,
  production_batch_id,
  ingredient_id,
  consumed_quantity,
  created_at
) ON public.production_consumptions TO authenticated;

-- Table 11: sales
-- Operational revenue columns only! Financial cost column (`total_cogs`) is
-- intentionally NOT granted to `authenticated`.
-- Direct INSERT/UPDATE/DELETE denied (managed only by future complete_sale RPC).
GRANT SELECT (
  id,
  reference_code,
  sold_by,
  total_revenue,
  notes,
  idempotency_key,
  sold_at
) ON public.sales TO authenticated;

-- Table 12: sale_items
-- Operational line columns only! Financial cost columns (`unit_cost_snapshot`,
-- `line_cogs`) are intentionally NOT granted to `authenticated`.
-- Direct INSERT/UPDATE/DELETE denied (managed only by future complete_sale RPC).
GRANT SELECT (
  id,
  sale_id,
  product_id,
  quantity_sold,
  unit_price_snapshot,
  line_revenue,
  created_at
) ON public.sale_items TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. Row Level Security Policies (All 12 Application Tables)
-- -----------------------------------------------------------------------------

-- 6.1 profiles
CREATE POLICY profiles_select_own_or_owner
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_owner()
    OR (id = auth.uid() AND status = 'active')
  );

CREATE POLICY profiles_update_own_active
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid() AND status = 'active')
  WITH CHECK (id = auth.uid() AND status = 'active');

-- 6.2 ingredients
CREATE POLICY ingredients_select_owner_or_production
  ON public.ingredients
  FOR SELECT
  TO authenticated
  USING (
    public.has_active_role(ARRAY['owner', 'production_staff']::public.user_role[])
  );

CREATE POLICY ingredients_insert_owner
  ON public.ingredients
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_owner());

CREATE POLICY ingredients_update_owner
  ON public.ingredients
  FOR UPDATE
  TO authenticated
  USING (public.is_active_owner())
  WITH CHECK (public.is_active_owner());

-- 6.3 products
CREATE POLICY products_select_by_role
  ON public.products
  FOR SELECT
  TO authenticated
  USING (
    public.has_active_role(ARRAY['owner', 'production_staff']::public.user_role[])
    OR (public.get_active_user_role() = 'cashier'::public.user_role AND is_active = true)
  );

CREATE POLICY products_insert_owner
  ON public.products
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_owner());

CREATE POLICY products_update_owner
  ON public.products
  FOR UPDATE
  TO authenticated
  USING (public.is_active_owner())
  WITH CHECK (public.is_active_owner());

-- 6.4 recipe_items
CREATE POLICY recipe_items_select_owner_or_production
  ON public.recipe_items
  FOR SELECT
  TO authenticated
  USING (
    public.has_active_role(ARRAY['owner', 'production_staff']::public.user_role[])
  );

CREATE POLICY recipe_items_insert_owner
  ON public.recipe_items
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_owner());

CREATE POLICY recipe_items_update_owner
  ON public.recipe_items
  FOR UPDATE
  TO authenticated
  USING (public.is_active_owner())
  WITH CHECK (public.is_active_owner());

CREATE POLICY recipe_items_delete_owner
  ON public.recipe_items
  FOR DELETE
  TO authenticated
  USING (public.is_active_owner());

-- 6.5 ingredient_stock_balances
CREATE POLICY ingredient_stock_balances_select_owner_or_production
  ON public.ingredient_stock_balances
  FOR SELECT
  TO authenticated
  USING (
    public.has_active_role(ARRAY['owner', 'production_staff']::public.user_role[])
  );

-- 6.6 product_stock_balances
CREATE POLICY product_stock_balances_select_by_role
  ON public.product_stock_balances
  FOR SELECT
  TO authenticated
  USING (
    public.has_active_role(ARRAY['owner', 'production_staff']::public.user_role[])
    OR (
      public.get_active_user_role() = 'cashier'::public.user_role
      AND EXISTS (
        SELECT 1
        FROM public.products AS p
        WHERE p.id = product_stock_balances.product_id
          AND p.is_active = true
      )
    )
  );

-- 6.7 ingredient_movements
CREATE POLICY ingredient_movements_select_owner_or_production
  ON public.ingredient_movements
  FOR SELECT
  TO authenticated
  USING (
    public.has_active_role(ARRAY['owner', 'production_staff']::public.user_role[])
  );

-- 6.8 product_movements
CREATE POLICY product_movements_select_owner_or_production
  ON public.product_movements
  FOR SELECT
  TO authenticated
  USING (
    public.has_active_role(ARRAY['owner', 'production_staff']::public.user_role[])
  );

-- 6.9 production_batches
CREATE POLICY production_batches_select_owner_or_production
  ON public.production_batches
  FOR SELECT
  TO authenticated
  USING (
    public.has_active_role(ARRAY['owner', 'production_staff']::public.user_role[])
  );

-- 6.10 production_consumptions
CREATE POLICY production_consumptions_select_owner_or_production
  ON public.production_consumptions
  FOR SELECT
  TO authenticated
  USING (
    public.has_active_role(ARRAY['owner', 'production_staff']::public.user_role[])
  );

-- 6.11 sales
-- Active owners see all sales; active cashiers see only sales they recorded.
-- Production staff and inactive users are denied.
CREATE POLICY sales_select_owner_or_own_cashier
  ON public.sales
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_owner()
    OR (
      public.get_active_user_role() = 'cashier'::public.user_role
      AND sold_by = auth.uid()
    )
  );

-- 6.12 sale_items
-- Active owners see all sale items; active cashiers see items for their own sales only.
-- Production staff and inactive users are denied.
CREATE POLICY sale_items_select_owner_or_own_cashier
  ON public.sale_items
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_owner()
    OR (
      public.get_active_user_role() = 'cashier'::public.user_role
      AND EXISTS (
        SELECT 1
        FROM public.sales AS s
        WHERE s.id = sale_items.sale_id
          AND s.sold_by = auth.uid()
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 7. Operational Projections (security_invoker = true Views)
-- -----------------------------------------------------------------------------
-- Because financial columns are revoked from `authenticated` on the 8 tables
-- below, PostgREST wildcard queries (`select=*`) against the base tables are
-- rejected by PostgreSQL. These `security_invoker = true` views project only
-- the non-financial operational columns while preserving full caller RLS.

CREATE VIEW public.v_ingredient_stock_quantities
WITH (security_invoker = true) AS
SELECT
  ingredient_id,
  quantity_on_hand,
  updated_at
FROM public.ingredient_stock_balances;

CREATE VIEW public.v_product_stock_quantities
WITH (security_invoker = true) AS
SELECT
  product_id,
  quantity_on_hand,
  updated_at
FROM public.product_stock_balances;

CREATE VIEW public.v_ingredient_movements_operational
WITH (security_invoker = true) AS
SELECT
  id,
  ingredient_id,
  movement_type,
  quantity_change,
  quantity_before,
  quantity_after,
  reference_type,
  reference_id,
  performed_by,
  notes,
  moved_at
FROM public.ingredient_movements;

CREATE VIEW public.v_product_movements_operational
WITH (security_invoker = true) AS
SELECT
  id,
  product_id,
  movement_type,
  quantity_change,
  quantity_before,
  quantity_after,
  reference_type,
  reference_id,
  performed_by,
  notes,
  moved_at
FROM public.product_movements;

CREATE VIEW public.v_production_batches_operational
WITH (security_invoker = true) AS
SELECT
  id,
  reference_code,
  product_id,
  quantity_produced,
  produced_by,
  notes,
  idempotency_key,
  produced_at
FROM public.production_batches;

CREATE VIEW public.v_production_consumptions_operational
WITH (security_invoker = true) AS
SELECT
  id,
  production_batch_id,
  ingredient_id,
  consumed_quantity,
  created_at
FROM public.production_consumptions;

CREATE VIEW public.v_sales_operational
WITH (security_invoker = true) AS
SELECT
  id,
  reference_code,
  sold_by,
  total_revenue,
  notes,
  idempotency_key,
  sold_at
FROM public.sales;

CREATE VIEW public.v_sale_items_operational
WITH (security_invoker = true) AS
SELECT
  id,
  sale_id,
  product_id,
  quantity_sold,
  unit_price_snapshot,
  line_revenue,
  created_at
FROM public.sale_items;

REVOKE ALL ON TABLE
  public.v_ingredient_stock_quantities,
  public.v_product_stock_quantities,
  public.v_ingredient_movements_operational,
  public.v_product_movements_operational,
  public.v_production_batches_operational,
  public.v_production_consumptions_operational,
  public.v_sales_operational,
  public.v_sale_items_operational
FROM PUBLIC, anon;

GRANT SELECT ON TABLE
  public.v_ingredient_stock_quantities,
  public.v_product_stock_quantities,
  public.v_ingredient_movements_operational,
  public.v_product_movements_operational,
  public.v_production_batches_operational,
  public.v_production_consumptions_operational,
  public.v_sales_operational,
  public.v_sale_items_operational
TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 8. Owner-Only Financial & Costing Interfaces (SECURITY DEFINER Functions)
-- -----------------------------------------------------------------------------
-- Justification for SECURITY DEFINER:
--   All authenticated users share the PostgreSQL `authenticated` role, from
--   which sensitive financial columns are revoked at the column level. These
--   functions explicitly enforce `public.is_active_owner()` before returning
--   inventory valuation, unit costs, COGS, or estimated gross profit data.

CREATE OR REPLACE FUNCTION public.get_owner_ingredient_stock_balances()
RETURNS TABLE (
  ingredient_id uuid,
  quantity_on_hand numeric(14, 3),
  total_value numeric(16, 2),
  weighted_avg_unit_cost numeric(16, 4),
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to view ingredient financial valuations.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    b.ingredient_id,
    b.quantity_on_hand,
    b.total_value,
    CASE
      WHEN b.quantity_on_hand > 0 THEN round(b.total_value / b.quantity_on_hand, 4)
      ELSE 0::numeric(16, 4)
    END AS weighted_avg_unit_cost,
    b.updated_at
  FROM public.ingredient_stock_balances AS b;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_owner_product_stock_balances()
RETURNS TABLE (
  product_id uuid,
  quantity_on_hand integer,
  total_value numeric(16, 2),
  weighted_avg_unit_cost numeric(16, 4),
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to view product financial valuations.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    b.product_id,
    b.quantity_on_hand,
    b.total_value,
    CASE
      WHEN b.quantity_on_hand > 0 THEN round(b.total_value / b.quantity_on_hand, 4)
      ELSE 0::numeric(16, 4)
    END AS weighted_avg_unit_cost,
    b.updated_at
  FROM public.product_stock_balances AS b;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_owner_ingredient_movements()
RETURNS SETOF public.ingredient_movements
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to view ingredient cost movements.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT *
  FROM public.ingredient_movements
  ORDER BY moved_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_owner_product_movements()
RETURNS SETOF public.product_movements
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to view product cost movements.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT *
  FROM public.product_movements
  ORDER BY moved_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_owner_production_batches()
RETURNS SETOF public.production_batches
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to view production cost data.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT *
  FROM public.production_batches
  ORDER BY produced_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_owner_production_consumptions()
RETURNS SETOF public.production_consumptions
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to view production consumption costs.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT *
  FROM public.production_consumptions
  ORDER BY created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_owner_sales()
RETURNS TABLE (
  id uuid,
  reference_code text,
  sold_by uuid,
  total_revenue numeric(16, 2),
  total_cogs numeric(16, 2),
  estimated_gross_profit numeric(16, 2),
  notes text,
  idempotency_key text,
  sold_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to view sales COGS and estimated gross profit.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    s.id,
    s.reference_code,
    s.sold_by,
    s.total_revenue,
    s.total_cogs,
    (s.total_revenue - s.total_cogs)::numeric(16, 2) AS estimated_gross_profit,
    s.notes,
    s.idempotency_key,
    s.sold_at
  FROM public.sales AS s
  ORDER BY s.sold_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_owner_sale_items()
RETURNS TABLE (
  id uuid,
  sale_id uuid,
  product_id uuid,
  quantity_sold integer,
  unit_price_snapshot numeric(16, 2),
  unit_cost_snapshot numeric(16, 4),
  line_revenue numeric(16, 2),
  line_cogs numeric(16, 2),
  estimated_line_gross_profit numeric(16, 2),
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to view sale item COGS and estimated gross profit.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    si.id,
    si.sale_id,
    si.product_id,
    si.quantity_sold,
    si.unit_price_snapshot,
    si.unit_cost_snapshot,
    si.line_revenue,
    si.line_cogs,
    (si.line_revenue - si.line_cogs)::numeric(16, 2) AS estimated_line_gross_profit,
    si.created_at
  FROM public.sale_items AS si
  ORDER BY si.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_owner_ingredient_stock_balances() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_owner_product_stock_balances() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_owner_ingredient_movements() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_owner_product_movements() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_owner_production_batches() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_owner_production_consumptions() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_owner_sales() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_owner_sale_items() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_owner_ingredient_stock_balances() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_owner_product_stock_balances() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_owner_ingredient_movements() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_owner_product_movements() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_owner_production_batches() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_owner_production_consumptions() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_owner_sales() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_owner_sale_items() TO authenticated, service_role;
