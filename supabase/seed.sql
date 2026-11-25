-- =============================================================================
-- StockWise — Optional Local Development Seed Data (Phase 2A)
-- =============================================================================
-- PURPOSE:
--   Provides clearly identified, fictional single-location bakery master data
--   (ingredients, finished products, and per-unit recipes) for local testing.
--
-- IMPORTANT SAFEGUARDS:
--   - Local development ONLY. Do NOT apply automatically to hosted Supabase.
--   - No fake sales transactions, no fake production batches, no fake reports.
--   - No demo auth accounts, passwords, or real personal information.
--   - Initial stock balances remain 0 quantity and 0.00 IDR value (initialized
--     automatically by AFTER INSERT triggers on ingredients and products).
--   - Safe to re-run (idempotent via ON CONFLICT DO NOTHING).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Fictional Raw Ingredients (Canonical Base Units: g, ml, pcs)
-- -----------------------------------------------------------------------------

INSERT INTO public.ingredients (code, name, base_unit, min_stock_threshold, is_active)
VALUES
  ('ING-FLOUR-001', 'Bread Flour (High Protein)', 'g', 5000.000, true),
  ('ING-SUGAR-001', 'Granulated White Sugar', 'g', 2000.000, true),
  ('ING-BUTTER-001', 'Unsalted Bakery Butter', 'g', 1500.000, true),
  ('ING-EGG-001', 'Fresh Chicken Eggs', 'pcs', 30.000, true),
  ('ING-CHOC-001', 'Dark Baking Chocolate', 'g', 1000.000, true),
  ('ING-MILK-001', 'Full Cream Milk', 'ml', 2000.000, true),
  ('ING-CINN-001', 'Ground Cinnamon', 'g', 250.000, true)
ON CONFLICT (code) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Fictional Finished Bakery Products (Prices in Indonesian Rupiah — IDR)
-- -----------------------------------------------------------------------------

INSERT INTO public.products (code, name, description, selling_price, min_stock_threshold, is_active)
VALUES
  (
    'PRD-CHOC-BREAD',
    'Chocolate Bread',
    'Soft bakery loaf filled with dark baking chocolate (fictional local seed item).',
    18000.00,
    10,
    true
  ),
  (
    'PRD-BUTTER-CROI',
    'Butter Croissant',
    'Flaky laminated pastry made with unsalted bakery butter (fictional local seed item).',
    24000.00,
    8,
    true
  ),
  (
    'PRD-CINN-ROLL',
    'Cinnamon Roll',
    'Sweet baked roll swirled with butter, sugar, and ground cinnamon (fictional local seed item).',
    22000.00,
    8,
    true
  )
ON CONFLICT (code) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. Per-Unit Recipe Items (Ingredient quantity required per 1 product unit)
-- -----------------------------------------------------------------------------

-- Chocolate Bread (per 1 loaf/piece)
INSERT INTO public.recipe_items (product_id, ingredient_id, quantity_required)
SELECT p.id, i.id, v.qty
FROM (
  VALUES
    ('PRD-CHOC-BREAD', 'ING-FLOUR-001', 120.000::numeric(14, 3)),
    ('PRD-CHOC-BREAD', 'ING-SUGAR-001', 25.000::numeric(14, 3)),
    ('PRD-CHOC-BREAD', 'ING-BUTTER-001', 20.000::numeric(14, 3)),
    ('PRD-CHOC-BREAD', 'ING-EGG-001', 1.000::numeric(14, 3)),
    ('PRD-CHOC-BREAD', 'ING-CHOC-001', 45.000::numeric(14, 3)),
    ('PRD-CHOC-BREAD', 'ING-MILK-001', 60.000::numeric(14, 3)),

    -- Butter Croissant (per 1 piece)
    ('PRD-BUTTER-CROI', 'ING-FLOUR-001', 90.000::numeric(14, 3)),
    ('PRD-BUTTER-CROI', 'ING-SUGAR-001', 15.000::numeric(14, 3)),
    ('PRD-BUTTER-CROI', 'ING-BUTTER-001', 55.000::numeric(14, 3)),
    ('PRD-BUTTER-CROI', 'ING-MILK-001', 45.000::numeric(14, 3)),

    -- Cinnamon Roll (per 1 piece)
    ('PRD-CINN-ROLL', 'ING-FLOUR-001', 100.000::numeric(14, 3)),
    ('PRD-CINN-ROLL', 'ING-SUGAR-001', 35.000::numeric(14, 3)),
    ('PRD-CINN-ROLL', 'ING-BUTTER-001', 30.000::numeric(14, 3)),
    ('PRD-CINN-ROLL', 'ING-EGG-001', 1.000::numeric(14, 3)),
    ('PRD-CINN-ROLL', 'ING-MILK-001', 50.000::numeric(14, 3)),
    ('PRD-CINN-ROLL', 'ING-CINN-001', 6.000::numeric(14, 3))
) AS v(product_code, ingredient_code, qty)
JOIN public.products AS p ON p.code = v.product_code
JOIN public.ingredients AS i ON i.code = v.ingredient_code
ON CONFLICT (product_id, ingredient_id) DO NOTHING;

COMMIT;
