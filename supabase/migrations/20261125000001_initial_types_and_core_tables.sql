-- =============================================================================
-- StockWise Phase 2A — Migration 1: Custom Types, Triggers, and Core Tables
-- =============================================================================
-- Tables created (4 of 12):
--   1. public.profiles
--   2. public.ingredients
--   3. public.products
--   4. public.recipe_items
--
-- Design Notes:
--   - Single-location bakery model using Indonesian Rupiah (IDR).
--   - Raw ingredients use canonical base units ('g', 'ml', 'pcs') to avoid
--     unit conversion rounding drift across recipes, balances, and costing.
--   - Finished products use indivisible integer stock quantities.
--   - All foreign keys preserve historical records via ON DELETE RESTRICT.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Custom ENUM Types
-- -----------------------------------------------------------------------------

CREATE TYPE public.user_role AS ENUM (
  'owner',
  'production_staff',
  'cashier'
);

CREATE TYPE public.account_status AS ENUM (
  'active',
  'inactive'
);

CREATE TYPE public.base_unit AS ENUM (
  'g',
  'ml',
  'pcs'
);

CREATE TYPE public.ingredient_movement_type AS ENUM (
  'stock_in',
  'production_consumption',
  'adjustment_in',
  'adjustment_out'
);

CREATE TYPE public.product_movement_type AS ENUM (
  'production_output',
  'sale_deduction',
  'adjustment_in',
  'adjustment_out'
);

COMMENT ON TYPE public.user_role IS 'Standardized StockWise RBAC roles: owner, production_staff, cashier.';
COMMENT ON TYPE public.account_status IS 'Account activation state. Inactive users are denied business data access.';
COMMENT ON TYPE public.base_unit IS 'Canonical raw ingredient measurement base units (grams, milliliters, pieces).';
COMMENT ON TYPE public.ingredient_movement_type IS 'Allowed raw ingredient stock movement categories.';
COMMENT ON TYPE public.product_movement_type IS 'Allowed finished bakery product stock movement categories.';

-- -----------------------------------------------------------------------------
-- 2. Safe updated_at Trigger Function
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.set_updated_at() IS 'Updates NEW.updated_at to current transaction timestamp on row modification.';

-- -----------------------------------------------------------------------------
-- 3. Table 1: public.profiles
-- -----------------------------------------------------------------------------

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  full_name text NOT NULL,
  role public.user_role NOT NULL,
  status public.account_status NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT chk_profiles_full_name_length
    CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 120)
);

COMMENT ON TABLE public.profiles IS 'Application staff profiles mapped 1:1 to Supabase auth.users. Source of truth for RBAC roles and active status.';
COMMENT ON COLUMN public.profiles.id IS 'Matches auth.users.id (1:1). Uses ON DELETE RESTRICT to protect historical user audit trails.';
COMMENT ON COLUMN public.profiles.full_name IS 'Staff member display name (1-120 non-blank characters).';
COMMENT ON COLUMN public.profiles.role IS 'Authoritative RBAC role (owner, production_staff, cashier). Never trusted from client input.';
COMMENT ON COLUMN public.profiles.status IS 'Account status (active or inactive). Inactive accounts are blocked by RLS.';

CREATE INDEX idx_profiles_role_status ON public.profiles (role, status);

CREATE TRIGGER trg_profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Table 2: public.ingredients
-- -----------------------------------------------------------------------------

CREATE TABLE public.ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  name text NOT NULL,
  base_unit public.base_unit NOT NULL,
  min_stock_threshold numeric(14, 3) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT uq_ingredients_code UNIQUE (code),
  CONSTRAINT chk_ingredients_code_format
    CHECK (code ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'),
  CONSTRAINT chk_ingredients_name_length
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  CONSTRAINT chk_ingredients_min_stock_non_negative
    CHECK (min_stock_threshold >= 0)
);

COMMENT ON TABLE public.ingredients IS 'Master catalog of raw bakery ingredients tracked in canonical base units.';
COMMENT ON COLUMN public.ingredients.code IS 'Unique normalized SKU/code (2-32 uppercase alphanumeric, hyphen, or underscore characters).';
COMMENT ON COLUMN public.ingredients.base_unit IS 'Canonical unit of measure (g, ml, pcs) used for recipes, balances, and weighted-average costing.';
COMMENT ON COLUMN public.ingredients.min_stock_threshold IS 'Low-stock alert threshold in base_unit (numeric(14,3), >= 0).';
COMMENT ON COLUMN public.ingredients.is_active IS 'Soft-deactivation flag; referenced ingredients should be deactivated rather than deleted.';

CREATE INDEX idx_ingredients_active_name ON public.ingredients (is_active, name);

CREATE TRIGGER trg_ingredients_set_updated_at
  BEFORE UPDATE ON public.ingredients
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. Table 3: public.products
-- -----------------------------------------------------------------------------

CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  name text NOT NULL,
  description text NULL,
  selling_price numeric(16, 2) NOT NULL,
  min_stock_threshold integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT uq_products_code UNIQUE (code),
  CONSTRAINT chk_products_code_format
    CHECK (code ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'),
  CONSTRAINT chk_products_name_length
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  CONSTRAINT chk_products_description_length
    CHECK (description IS NULL OR char_length(btrim(description)) <= 500),
  CONSTRAINT chk_products_selling_price_positive
    CHECK (selling_price > 0),
  CONSTRAINT chk_products_min_stock_non_negative
    CHECK (min_stock_threshold >= 0)
);

COMMENT ON TABLE public.products IS 'Master catalog of finished bakery products sold to customers in indivisible integer units.';
COMMENT ON COLUMN public.products.code IS 'Unique normalized product code (2-32 uppercase alphanumeric, hyphen, or underscore characters).';
COMMENT ON COLUMN public.products.selling_price IS 'Current unit selling price in Indonesian Rupiah (IDR, numeric(16,2), > 0).';
COMMENT ON COLUMN public.products.min_stock_threshold IS 'Low finished-stock alert threshold in integer units (>= 0).';
COMMENT ON COLUMN public.products.is_active IS 'Soft-deactivation flag; cashiers can only view active products.';

CREATE INDEX idx_products_active_name ON public.products (is_active, name);

CREATE TRIGGER trg_products_set_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. Table 4: public.recipe_items
-- -----------------------------------------------------------------------------

CREATE TABLE public.recipe_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE RESTRICT,
  quantity_required numeric(14, 3) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT uq_recipe_items_product_ingredient UNIQUE (product_id, ingredient_id),
  CONSTRAINT chk_recipe_items_quantity_positive CHECK (quantity_required > 0)
);

COMMENT ON TABLE public.recipe_items IS 'Defines raw ingredient quantities (in each ingredient base_unit) required to produce 1 finished product unit.';
COMMENT ON COLUMN public.recipe_items.quantity_required IS 'Positive ingredient quantity required per 1 finished product unit (numeric(14,3), > 0).';

CREATE INDEX idx_recipe_items_ingredient_id ON public.recipe_items (ingredient_id);

CREATE TRIGGER trg_recipe_items_set_updated_at
  BEFORE UPDATE ON public.recipe_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
