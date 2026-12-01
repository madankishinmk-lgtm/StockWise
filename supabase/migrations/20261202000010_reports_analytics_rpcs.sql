-- =============================================================================
-- StockWise Phase 5.1 — Migration 10: Reports & Analytics Indexes and RPCs
-- =============================================================================
-- Additive, non-destructive migration preserving the 12-table architecture.
--
-- Adds:
--   1. Four supporting time-range indexes for movement and production reporting:
--      - idx_ingredient_movements_moved_at
--      - idx_ingredient_movements_type_moved_at
--      - idx_product_movements_moved_at
--      - idx_production_batches_produced_at
--   2. Eight Owner-only read-only reporting RPCs (STABLE, SECURITY DEFINER,
--      SET search_path = ''):
--      - public.get_report_sales_summary(date, date)
--      - public.get_report_sales_trend(date, date, text)
--      - public.get_report_product_sales(date, date)
--      - public.get_report_inventory_summary()
--      - public.get_report_ingredient_movements_summary(date, date)
--      - public.get_report_production_summary(date, date)
--      - public.get_report_production_trend(date, date, text)
--      - public.get_report_production_consumption(date, date)
--
-- Canonical Reporting Rules:
--   - Timezone: Asia/Jakarta (WIB, UTC+7) for all date boundaries and buckets.
--   - Date range: inclusive user dates converted to half-open timestamptz
--     interval [start_date 00:00 WIB, (end_date + 1) 00:00 WIB).
--   - Maximum range: 366 inclusive days per date-bounded request.
--   - Precision: exact PostgreSQL NUMERIC arithmetic only (zero FLOAT/DOUBLE).
--   - Historical accuracy: includes inactive products/ingredients with
--     historical transactions; uses preserved price and cost snapshots.
--   - Profitability: Estimated Gross Profit = total_revenue - total_cogs
--     (operating expenses excluded; no Net Profit).
--   - Security: all 8 RPCs enforce public.is_active_owner() (SQLSTATE 42501),
--     revoke PUBLIC/anon EXECUTE, and grant EXECUTE to authenticated/service_role.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Supporting Time-Range Indexes
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_ingredient_movements_moved_at
  ON public.ingredient_movements (moved_at DESC);

CREATE INDEX IF NOT EXISTS idx_ingredient_movements_type_moved_at
  ON public.ingredient_movements (movement_type, moved_at DESC);

CREATE INDEX IF NOT EXISTS idx_product_movements_moved_at
  ON public.product_movements (moved_at DESC);

CREATE INDEX IF NOT EXISTS idx_production_batches_produced_at
  ON public.production_batches (produced_at DESC);

-- -----------------------------------------------------------------------------
-- 2. RPC A: public.get_report_sales_summary(p_start_date, p_end_date)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_report_sales_summary(
  p_start_date date,
  p_end_date date
)
RETURNS TABLE (
  total_revenue numeric(16, 2),
  total_cogs numeric(16, 2),
  estimated_gross_profit numeric(16, 2),
  estimated_gross_margin_pct numeric(7, 2),
  completed_transactions bigint,
  average_transaction_value numeric(16, 2),
  units_sold bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_start_ts timestamptz;
  v_end_ts timestamptz;
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to access sales summary reports.'
      USING ERRCODE = '42501';
  END IF;

  IF p_start_date IS NULL OR p_end_date IS NULL THEN
    RAISE EXCEPTION 'Start date and end date are required.'
      USING ERRCODE = '22023';
  END IF;

  IF p_start_date > p_end_date THEN
    RAISE EXCEPTION 'Start date (%) cannot be after end date (%).', p_start_date, p_end_date
      USING ERRCODE = '22023';
  END IF;

  IF (p_end_date - p_start_date) + 1 > 366 THEN
    RAISE EXCEPTION 'Date range cannot exceed 366 days.'
      USING ERRCODE = '22023';
  END IF;

  v_start_ts := (p_start_date::timestamp AT TIME ZONE 'Asia/Jakarta');
  v_end_ts := ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta');

  RETURN QUERY
  WITH sales_agg AS (
    SELECT
      COALESCE(SUM(s.total_revenue), 0::numeric)::numeric(16, 2) AS sum_revenue,
      COALESCE(SUM(s.total_cogs), 0::numeric)::numeric(16, 2) AS sum_cogs,
      COUNT(s.id)::bigint AS tx_count
    FROM public.sales AS s
    WHERE s.sold_at >= v_start_ts
      AND s.sold_at < v_end_ts
  ),
  units_agg AS (
    SELECT
      COALESCE(SUM(si.quantity_sold), 0)::bigint AS sum_units
    FROM public.sale_items AS si
    JOIN public.sales AS s ON s.id = si.sale_id
    WHERE s.sold_at >= v_start_ts
      AND s.sold_at < v_end_ts
  )
  SELECT
    sa.sum_revenue AS total_revenue,
    sa.sum_cogs AS total_cogs,
    (sa.sum_revenue - sa.sum_cogs)::numeric(16, 2) AS estimated_gross_profit,
    CASE
      WHEN sa.sum_revenue > 0 THEN
        round(((sa.sum_revenue - sa.sum_cogs) / sa.sum_revenue) * 100::numeric, 2)::numeric(7, 2)
      ELSE 0::numeric(7, 2)
    END AS estimated_gross_margin_pct,
    sa.tx_count AS completed_transactions,
    CASE
      WHEN sa.tx_count > 0 THEN
        round(sa.sum_revenue / sa.tx_count::numeric, 2)::numeric(16, 2)
      ELSE 0::numeric(16, 2)
    END AS average_transaction_value,
    ua.sum_units AS units_sold
  FROM sales_agg AS sa
  CROSS JOIN units_agg AS ua;
END;
$$;

COMMENT ON FUNCTION public.get_report_sales_summary(date, date) IS
  'Owner-only sales KPI summary in Asia/Jakarta WIB (half-open date range, max 366 days). Computes Revenue, Recorded COGS, Estimated Gross Profit (excluding operating expenses), Margin %, Completed Transactions, ATV, and Units Sold without header/line join fan-out.';

-- -----------------------------------------------------------------------------
-- 3. RPC B: public.get_report_sales_trend(p_start_date, p_end_date, p_granularity)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_report_sales_trend(
  p_start_date date,
  p_end_date date,
  p_granularity text DEFAULT 'day'
)
RETURNS TABLE (
  bucket_date date,
  revenue numeric(16, 2),
  cogs numeric(16, 2),
  estimated_gross_profit numeric(16, 2),
  transaction_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_granularity text;
  v_start_ts timestamptz;
  v_end_ts timestamptz;
  v_bucket_start date;
  v_bucket_end date;
  v_step interval;
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to access sales trend reports.'
      USING ERRCODE = '42501';
  END IF;

  IF p_start_date IS NULL OR p_end_date IS NULL THEN
    RAISE EXCEPTION 'Start date and end date are required.'
      USING ERRCODE = '22023';
  END IF;

  IF p_start_date > p_end_date THEN
    RAISE EXCEPTION 'Start date (%) cannot be after end date (%).', p_start_date, p_end_date
      USING ERRCODE = '22023';
  END IF;

  IF (p_end_date - p_start_date) + 1 > 366 THEN
    RAISE EXCEPTION 'Date range cannot exceed 366 days.'
      USING ERRCODE = '22023';
  END IF;

  v_granularity := lower(btrim(COALESCE(p_granularity, '')));
  IF v_granularity NOT IN ('day', 'week', 'month') THEN
    RAISE EXCEPTION 'Invalid granularity "%". Allowed values: day, week, month.', COALESCE(p_granularity, '')
      USING ERRCODE = '22023';
  END IF;

  v_start_ts := (p_start_date::timestamp AT TIME ZONE 'Asia/Jakarta');
  v_end_ts := ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta');
  v_bucket_start := date_trunc(v_granularity, p_start_date::timestamp)::date;
  v_bucket_end := date_trunc(v_granularity, p_end_date::timestamp)::date;
  v_step := CASE v_granularity
    WHEN 'day' THEN interval '1 day'
    WHEN 'week' THEN interval '1 week'
    WHEN 'month' THEN interval '1 month'
  END;

  RETURN QUERY
  WITH series AS (
    SELECT gs::date AS b_date
    FROM generate_series(v_bucket_start::timestamp, v_bucket_end::timestamp, v_step) AS gs
  ),
  bucketed AS (
    SELECT
      date_trunc(v_granularity, (s.sold_at AT TIME ZONE 'Asia/Jakarta'))::date AS b_date,
      COALESCE(SUM(s.total_revenue), 0::numeric)::numeric(16, 2) AS sum_revenue,
      COALESCE(SUM(s.total_cogs), 0::numeric)::numeric(16, 2) AS sum_cogs,
      COUNT(s.id)::bigint AS tx_count
    FROM public.sales AS s
    WHERE s.sold_at >= v_start_ts
      AND s.sold_at < v_end_ts
    GROUP BY 1
  )
  SELECT
    sr.b_date AS bucket_date,
    COALESCE(b.sum_revenue, 0::numeric(16, 2)) AS revenue,
    COALESCE(b.sum_cogs, 0::numeric(16, 2)) AS cogs,
    (COALESCE(b.sum_revenue, 0::numeric(16, 2)) - COALESCE(b.sum_cogs, 0::numeric(16, 2)))::numeric(16, 2) AS estimated_gross_profit,
    COALESCE(b.tx_count, 0::bigint) AS transaction_count
  FROM series AS sr
  LEFT JOIN bucketed AS b ON b.b_date = sr.b_date
  ORDER BY sr.b_date ASC;
END;
$$;

COMMENT ON FUNCTION public.get_report_sales_trend(date, date, text) IS
  'Owner-only gap-filled sales trend series grouped by day, week, or month in Asia/Jakarta WIB (max 366 days).';

-- -----------------------------------------------------------------------------
-- 4. RPC C: public.get_report_product_sales(p_start_date, p_end_date)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_report_product_sales(
  p_start_date date,
  p_end_date date
)
RETURNS TABLE (
  product_id uuid,
  product_code text,
  product_name text,
  is_active boolean,
  quantity_sold bigint,
  revenue numeric(16, 2),
  cogs numeric(16, 2),
  estimated_gross_profit numeric(16, 2),
  estimated_gross_margin_pct numeric(7, 2),
  transaction_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_start_ts timestamptz;
  v_end_ts timestamptz;
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to access product sales reports.'
      USING ERRCODE = '42501';
  END IF;

  IF p_start_date IS NULL OR p_end_date IS NULL THEN
    RAISE EXCEPTION 'Start date and end date are required.'
      USING ERRCODE = '22023';
  END IF;

  IF p_start_date > p_end_date THEN
    RAISE EXCEPTION 'Start date (%) cannot be after end date (%).', p_start_date, p_end_date
      USING ERRCODE = '22023';
  END IF;

  IF (p_end_date - p_start_date) + 1 > 366 THEN
    RAISE EXCEPTION 'Date range cannot exceed 366 days.'
      USING ERRCODE = '22023';
  END IF;

  v_start_ts := (p_start_date::timestamp AT TIME ZONE 'Asia/Jakarta');
  v_end_ts := ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta');

  RETURN QUERY
  SELECT
    p.id AS product_id,
    p.code AS product_code,
    p.name AS product_name,
    p.is_active AS is_active,
    COALESCE(SUM(si.quantity_sold), 0)::bigint AS quantity_sold,
    COALESCE(SUM(si.line_revenue), 0::numeric)::numeric(16, 2) AS revenue,
    COALESCE(SUM(si.line_cogs), 0::numeric)::numeric(16, 2) AS cogs,
    (COALESCE(SUM(si.line_revenue), 0::numeric) - COALESCE(SUM(si.line_cogs), 0::numeric))::numeric(16, 2) AS estimated_gross_profit,
    CASE
      WHEN COALESCE(SUM(si.line_revenue), 0::numeric) > 0 THEN
        round(
          ((COALESCE(SUM(si.line_revenue), 0::numeric) - COALESCE(SUM(si.line_cogs), 0::numeric))
            / COALESCE(SUM(si.line_revenue), 0::numeric)) * 100::numeric,
          2
        )::numeric(7, 2)
      ELSE 0::numeric(7, 2)
    END AS estimated_gross_margin_pct,
    COUNT(DISTINCT si.sale_id)::bigint AS transaction_count
  FROM public.sale_items AS si
  JOIN public.sales AS s ON s.id = si.sale_id
  JOIN public.products AS p ON p.id = si.product_id
  WHERE s.sold_at >= v_start_ts
    AND s.sold_at < v_end_ts
  GROUP BY p.id, p.code, p.name, p.is_active
  ORDER BY revenue DESC, quantity_sold DESC, p.name ASC;
END;
$$;

COMMENT ON FUNCTION public.get_report_product_sales(date, date) IS
  'Owner-only product sales performance and ranking using historical sale_items snapshots (includes inactive products with historical sales).';

-- -----------------------------------------------------------------------------
-- 5. RPC D: public.get_report_inventory_summary()
-- -----------------------------------------------------------------------------
-- Point-in-time snapshot of current operational stock levels, low-stock alerts,
-- and Owner-only weighted-average inventory valuations (IDR). Does NOT sum
-- heterogeneous raw ingredient quantities across g/ml/pcs.

CREATE OR REPLACE FUNCTION public.get_report_inventory_summary()
RETURNS TABLE (
  active_ingredient_count bigint,
  low_stock_ingredient_count bigint,
  critical_ingredient_count bigint,
  active_product_count bigint,
  low_stock_product_count bigint,
  critical_product_count bigint,
  total_product_units_on_hand bigint,
  ingredient_inventory_valuation numeric(16, 2),
  product_inventory_valuation numeric(16, 2),
  total_inventory_valuation numeric(16, 2),
  ingredient_stock_items jsonb,
  product_stock_items jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to access inventory valuation summary reports.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH ing_rows AS (
    SELECT
      i.id AS ingredient_id,
      i.code,
      i.name,
      i.base_unit,
      i.is_active,
      i.min_stock_threshold,
      COALESCE(b.quantity_on_hand, 0::numeric(14, 3)) AS quantity_on_hand,
      COALESCE(b.total_value, 0::numeric(16, 2)) AS total_value,
      CASE
        WHEN COALESCE(b.quantity_on_hand, 0::numeric) > 0 THEN
          round(COALESCE(b.total_value, 0::numeric) / b.quantity_on_hand, 4)::numeric(16, 4)
        ELSE 0::numeric(16, 4)
      END AS weighted_avg_unit_cost,
      CASE
        WHEN COALESCE(b.quantity_on_hand, 0::numeric) <= 0 THEN 'critical'
        WHEN COALESCE(b.quantity_on_hand, 0::numeric) <= i.min_stock_threshold THEN 'low'
        ELSE 'normal'
      END AS stock_status
    FROM public.ingredients AS i
    LEFT JOIN public.ingredient_stock_balances AS b ON b.ingredient_id = i.id
  ),
  prod_rows AS (
    SELECT
      p.id AS product_id,
      p.code,
      p.name,
      p.is_active,
      p.selling_price,
      p.min_stock_threshold,
      COALESCE(b.quantity_on_hand, 0)::integer AS quantity_on_hand,
      COALESCE(b.total_value, 0::numeric(16, 2)) AS total_value,
      CASE
        WHEN COALESCE(b.quantity_on_hand, 0) > 0 THEN
          round(COALESCE(b.total_value, 0::numeric) / b.quantity_on_hand::numeric, 4)::numeric(16, 4)
        ELSE 0::numeric(16, 4)
      END AS weighted_avg_unit_cost,
      CASE
        WHEN COALESCE(b.quantity_on_hand, 0) <= 0 THEN 'critical'
        WHEN COALESCE(b.quantity_on_hand, 0) <= p.min_stock_threshold THEN 'low'
        ELSE 'normal'
      END AS stock_status
    FROM public.products AS p
    LEFT JOIN public.product_stock_balances AS b ON b.product_id = p.id
  ),
  ing_summary AS (
    SELECT
      COUNT(*) FILTER (WHERE is_active)::bigint AS active_cnt,
      COUNT(*) FILTER (WHERE is_active AND stock_status IN ('critical', 'low'))::bigint AS low_cnt,
      COUNT(*) FILTER (WHERE is_active AND stock_status = 'critical')::bigint AS crit_cnt,
      COALESCE(SUM(total_value), 0::numeric)::numeric(16, 2) AS total_val,
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'ingredient_id', ingredient_id,
            'code', code,
            'name', name,
            'base_unit', base_unit,
            'is_active', is_active,
            'quantity_on_hand', quantity_on_hand,
            'min_stock_threshold', min_stock_threshold,
            'stock_status', stock_status,
            'total_value', total_value,
            'weighted_avg_unit_cost', weighted_avg_unit_cost
          )
          ORDER BY
            CASE stock_status WHEN 'critical' THEN 0 WHEN 'low' THEN 1 ELSE 2 END,
            name ASC
        ),
        '[]'::jsonb
      ) AS items_json
    FROM ing_rows
  ),
  prod_summary AS (
    SELECT
      COUNT(*) FILTER (WHERE is_active)::bigint AS active_cnt,
      COUNT(*) FILTER (WHERE is_active AND stock_status IN ('critical', 'low'))::bigint AS low_cnt,
      COUNT(*) FILTER (WHERE is_active AND stock_status = 'critical')::bigint AS crit_cnt,
      COALESCE(SUM(quantity_on_hand), 0)::bigint AS total_units,
      COALESCE(SUM(total_value), 0::numeric)::numeric(16, 2) AS total_val,
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'product_id', product_id,
            'code', code,
            'name', name,
            'is_active', is_active,
            'quantity_on_hand', quantity_on_hand,
            'min_stock_threshold', min_stock_threshold,
            'stock_status', stock_status,
            'selling_price', selling_price,
            'total_value', total_value,
            'weighted_avg_unit_cost', weighted_avg_unit_cost
          )
          ORDER BY
            CASE stock_status WHEN 'critical' THEN 0 WHEN 'low' THEN 1 ELSE 2 END,
            name ASC
        ),
        '[]'::jsonb
      ) AS items_json
    FROM prod_rows
  )
  SELECT
    i_s.active_cnt AS active_ingredient_count,
    i_s.low_cnt AS low_stock_ingredient_count,
    i_s.crit_cnt AS critical_ingredient_count,
    p_s.active_cnt AS active_product_count,
    p_s.low_cnt AS low_stock_product_count,
    p_s.crit_cnt AS critical_product_count,
    p_s.total_units AS total_product_units_on_hand,
    i_s.total_val AS ingredient_inventory_valuation,
    p_s.total_val AS product_inventory_valuation,
    (i_s.total_val + p_s.total_val)::numeric(16, 2) AS total_inventory_valuation,
    i_s.items_json AS ingredient_stock_items,
    p_s.items_json AS product_stock_items
  FROM ing_summary AS i_s
  CROSS JOIN prod_summary AS p_s;
END;
$$;

COMMENT ON FUNCTION public.get_report_inventory_summary() IS
  'Owner-only point-in-time inventory summary returning low-stock counts, per-ingredient stock items (preserving canonical base units without cross-unit summation), finished-product stock items, and IDR inventory valuations.';

-- -----------------------------------------------------------------------------
-- 6. RPC E: public.get_report_ingredient_movements_summary(p_start_date, p_end_date)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_report_ingredient_movements_summary(
  p_start_date date,
  p_end_date date
)
RETURNS TABLE (
  movement_type public.ingredient_movement_type,
  event_count bigint,
  total_value_change numeric(16, 2),
  total_abs_value numeric(16, 2)
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_start_ts timestamptz;
  v_end_ts timestamptz;
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to access ingredient movement summary reports.'
      USING ERRCODE = '42501';
  END IF;

  IF p_start_date IS NULL OR p_end_date IS NULL THEN
    RAISE EXCEPTION 'Start date and end date are required.'
      USING ERRCODE = '22023';
  END IF;

  IF p_start_date > p_end_date THEN
    RAISE EXCEPTION 'Start date (%) cannot be after end date (%).', p_start_date, p_end_date
      USING ERRCODE = '22023';
  END IF;

  IF (p_end_date - p_start_date) + 1 > 366 THEN
    RAISE EXCEPTION 'Date range cannot exceed 366 days.'
      USING ERRCODE = '22023';
  END IF;

  v_start_ts := (p_start_date::timestamp AT TIME ZONE 'Asia/Jakarta');
  v_end_ts := ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta');

  RETURN QUERY
  WITH all_types(m_type, sort_order) AS (
    VALUES
      ('stock_in'::public.ingredient_movement_type, 1),
      ('production_consumption'::public.ingredient_movement_type, 2),
      ('adjustment_in'::public.ingredient_movement_type, 3),
      ('adjustment_out'::public.ingredient_movement_type, 4)
  ),
  agg AS (
    SELECT
      m.movement_type AS m_type,
      COUNT(m.id)::bigint AS cnt,
      COALESCE(SUM(m.value_change), 0::numeric)::numeric(16, 2) AS sum_signed_val,
      COALESCE(SUM(ABS(m.value_change)), 0::numeric)::numeric(16, 2) AS sum_abs_val
    FROM public.ingredient_movements AS m
    WHERE m.moved_at >= v_start_ts
      AND m.moved_at < v_end_ts
    GROUP BY m.movement_type
  )
  SELECT
    t.m_type AS movement_type,
    COALESCE(a.cnt, 0::bigint) AS event_count,
    COALESCE(a.sum_signed_val, 0::numeric(16, 2)) AS total_value_change,
    COALESCE(a.sum_abs_val, 0::numeric(16, 2)) AS total_abs_value
  FROM all_types AS t
  LEFT JOIN agg AS a ON a.m_type = t.m_type
  ORDER BY t.sort_order ASC;
END;
$$;

COMMENT ON FUNCTION public.get_report_ingredient_movements_summary(date, date) IS
  'Owner-only ingredient movement summary grouped by movement_type in Asia/Jakarta WIB (max 366 days). Aggregates event counts and IDR values without summing heterogeneous ingredient base units.';

-- -----------------------------------------------------------------------------
-- 7. RPC F: public.get_report_production_summary(p_start_date, p_end_date)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_report_production_summary(
  p_start_date date,
  p_end_date date
)
RETURNS TABLE (
  total_batches bigint,
  total_units_produced bigint,
  total_production_cost numeric(16, 2),
  average_unit_cost numeric(16, 4),
  product_breakdown jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_start_ts timestamptz;
  v_end_ts timestamptz;
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to access production summary reports.'
      USING ERRCODE = '42501';
  END IF;

  IF p_start_date IS NULL OR p_end_date IS NULL THEN
    RAISE EXCEPTION 'Start date and end date are required.'
      USING ERRCODE = '22023';
  END IF;

  IF p_start_date > p_end_date THEN
    RAISE EXCEPTION 'Start date (%) cannot be after end date (%).', p_start_date, p_end_date
      USING ERRCODE = '22023';
  END IF;

  IF (p_end_date - p_start_date) + 1 > 366 THEN
    RAISE EXCEPTION 'Date range cannot exceed 366 days.'
      USING ERRCODE = '22023';
  END IF;

  v_start_ts := (p_start_date::timestamp AT TIME ZONE 'Asia/Jakarta');
  v_end_ts := ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta');

  RETURN QUERY
  WITH batch_totals AS (
    SELECT
      COUNT(pb.id)::bigint AS cnt_batches,
      COALESCE(SUM(pb.quantity_produced), 0)::bigint AS sum_units,
      COALESCE(SUM(pb.total_ingredient_cost), 0::numeric)::numeric(16, 2) AS sum_cost
    FROM public.production_batches AS pb
    WHERE pb.produced_at >= v_start_ts
      AND pb.produced_at < v_end_ts
  ),
  by_product AS (
    SELECT
      p.id AS product_id,
      p.code AS product_code,
      p.name AS product_name,
      p.is_active AS is_active,
      COUNT(pb.id)::bigint AS batch_count,
      COALESCE(SUM(pb.quantity_produced), 0)::bigint AS units_produced,
      COALESCE(SUM(pb.total_ingredient_cost), 0::numeric)::numeric(16, 2) AS total_cost,
      CASE
        WHEN COALESCE(SUM(pb.quantity_produced), 0) > 0 THEN
          round(COALESCE(SUM(pb.total_ingredient_cost), 0::numeric) / SUM(pb.quantity_produced)::numeric, 4)::numeric(16, 4)
        ELSE 0::numeric(16, 4)
      END AS avg_unit_cost
    FROM public.production_batches AS pb
    JOIN public.products AS p ON p.id = pb.product_id
    WHERE pb.produced_at >= v_start_ts
      AND pb.produced_at < v_end_ts
    GROUP BY p.id, p.code, p.name, p.is_active
  ),
  breakdown_json AS (
    SELECT
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'product_id', bp.product_id,
            'product_code', bp.product_code,
            'product_name', bp.product_name,
            'is_active', bp.is_active,
            'batch_count', bp.batch_count,
            'units_produced', bp.units_produced,
            'total_cost', bp.total_cost,
            'average_unit_cost', bp.avg_unit_cost
          )
          ORDER BY bp.units_produced DESC, bp.total_cost DESC, bp.product_name ASC
        ),
        '[]'::jsonb
      ) AS items_json
    FROM by_product AS bp
  )
  SELECT
    bt.cnt_batches AS total_batches,
    bt.sum_units AS total_units_produced,
    bt.sum_cost AS total_production_cost,
    CASE
      WHEN bt.sum_units > 0 THEN
        round(bt.sum_cost / bt.sum_units::numeric, 4)::numeric(16, 4)
      ELSE 0::numeric(16, 4)
    END AS average_unit_cost,
    bj.items_json AS product_breakdown
  FROM batch_totals AS bt
  CROSS JOIN breakdown_json AS bj;
END;
$$;

COMMENT ON FUNCTION public.get_report_production_summary(date, date) IS
  'Owner-only production summary and per-product performance breakdown in Asia/Jakarta WIB (max 366 days; includes inactive products with historical production).';

-- -----------------------------------------------------------------------------
-- 8. RPC G: public.get_report_production_trend(p_start_date, p_end_date, p_granularity)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_report_production_trend(
  p_start_date date,
  p_end_date date,
  p_granularity text DEFAULT 'day'
)
RETURNS TABLE (
  bucket_date date,
  batch_count bigint,
  units_produced bigint,
  production_cost numeric(16, 2)
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_granularity text;
  v_start_ts timestamptz;
  v_end_ts timestamptz;
  v_bucket_start date;
  v_bucket_end date;
  v_step interval;
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to access production trend reports.'
      USING ERRCODE = '42501';
  END IF;

  IF p_start_date IS NULL OR p_end_date IS NULL THEN
    RAISE EXCEPTION 'Start date and end date are required.'
      USING ERRCODE = '22023';
  END IF;

  IF p_start_date > p_end_date THEN
    RAISE EXCEPTION 'Start date (%) cannot be after end date (%).', p_start_date, p_end_date
      USING ERRCODE = '22023';
  END IF;

  IF (p_end_date - p_start_date) + 1 > 366 THEN
    RAISE EXCEPTION 'Date range cannot exceed 366 days.'
      USING ERRCODE = '22023';
  END IF;

  v_granularity := lower(btrim(COALESCE(p_granularity, '')));
  IF v_granularity NOT IN ('day', 'week', 'month') THEN
    RAISE EXCEPTION 'Invalid granularity "%". Allowed values: day, week, month.', COALESCE(p_granularity, '')
      USING ERRCODE = '22023';
  END IF;

  v_start_ts := (p_start_date::timestamp AT TIME ZONE 'Asia/Jakarta');
  v_end_ts := ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta');
  v_bucket_start := date_trunc(v_granularity, p_start_date::timestamp)::date;
  v_bucket_end := date_trunc(v_granularity, p_end_date::timestamp)::date;
  v_step := CASE v_granularity
    WHEN 'day' THEN interval '1 day'
    WHEN 'week' THEN interval '1 week'
    WHEN 'month' THEN interval '1 month'
  END;

  RETURN QUERY
  WITH series AS (
    SELECT gs::date AS b_date
    FROM generate_series(v_bucket_start::timestamp, v_bucket_end::timestamp, v_step) AS gs
  ),
  bucketed AS (
    SELECT
      date_trunc(v_granularity, (pb.produced_at AT TIME ZONE 'Asia/Jakarta'))::date AS b_date,
      COUNT(pb.id)::bigint AS cnt_batches,
      COALESCE(SUM(pb.quantity_produced), 0)::bigint AS sum_units,
      COALESCE(SUM(pb.total_ingredient_cost), 0::numeric)::numeric(16, 2) AS sum_cost
    FROM public.production_batches AS pb
    WHERE pb.produced_at >= v_start_ts
      AND pb.produced_at < v_end_ts
    GROUP BY 1
  )
  SELECT
    sr.b_date AS bucket_date,
    COALESCE(b.cnt_batches, 0::bigint) AS batch_count,
    COALESCE(b.sum_units, 0::bigint) AS units_produced,
    COALESCE(b.sum_cost, 0::numeric(16, 2)) AS production_cost
  FROM series AS sr
  LEFT JOIN bucketed AS b ON b.b_date = sr.b_date
  ORDER BY sr.b_date ASC;
END;
$$;

COMMENT ON FUNCTION public.get_report_production_trend(date, date, text) IS
  'Owner-only gap-filled production trend series grouped by day, week, or month in Asia/Jakarta WIB (max 366 days).';

-- -----------------------------------------------------------------------------
-- 9. RPC H: public.get_report_production_consumption(p_start_date, p_end_date)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_report_production_consumption(
  p_start_date date,
  p_end_date date
)
RETURNS TABLE (
  ingredient_id uuid,
  ingredient_code text,
  ingredient_name text,
  base_unit public.base_unit,
  is_active boolean,
  total_consumed_quantity numeric(14, 3),
  total_cost numeric(16, 2),
  production_batch_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_start_ts timestamptz;
  v_end_ts timestamptz;
BEGIN
  IF NOT public.is_active_owner() THEN
    RAISE EXCEPTION 'Forbidden: active owner role required to access production ingredient consumption reports.'
      USING ERRCODE = '42501';
  END IF;

  IF p_start_date IS NULL OR p_end_date IS NULL THEN
    RAISE EXCEPTION 'Start date and end date are required.'
      USING ERRCODE = '22023';
  END IF;

  IF p_start_date > p_end_date THEN
    RAISE EXCEPTION 'Start date (%) cannot be after end date (%).', p_start_date, p_end_date
      USING ERRCODE = '22023';
  END IF;

  IF (p_end_date - p_start_date) + 1 > 366 THEN
    RAISE EXCEPTION 'Date range cannot exceed 366 days.'
      USING ERRCODE = '22023';
  END IF;

  v_start_ts := (p_start_date::timestamp AT TIME ZONE 'Asia/Jakarta');
  v_end_ts := ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta');

  RETURN QUERY
  SELECT
    i.id AS ingredient_id,
    i.code AS ingredient_code,
    i.name AS ingredient_name,
    i.base_unit AS base_unit,
    i.is_active AS is_active,
    COALESCE(SUM(pc.consumed_quantity), 0::numeric)::numeric(14, 3) AS total_consumed_quantity,
    COALESCE(SUM(pc.total_cost), 0::numeric)::numeric(16, 2) AS total_cost,
    COUNT(DISTINCT pc.production_batch_id)::bigint AS production_batch_count
  FROM public.production_consumptions AS pc
  JOIN public.production_batches AS pb ON pb.id = pc.production_batch_id
  JOIN public.ingredients AS i ON i.id = pc.ingredient_id
  WHERE pb.produced_at >= v_start_ts
    AND pb.produced_at < v_end_ts
  GROUP BY i.id, i.code, i.name, i.base_unit, i.is_active
  ORDER BY total_cost DESC, i.name ASC;
END;
$$;

COMMENT ON FUNCTION public.get_report_production_consumption(date, date) IS
  'Owner-only production ingredient consumption report sourced authoritatively from production_consumptions filtered by production_batches.produced_at in Asia/Jakarta WIB (no double-counting with ingredient_movements).';

-- -----------------------------------------------------------------------------
-- 10. Least-Privilege Function Grants (Revoke PUBLIC/anon; Grant authenticated)
-- -----------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.get_report_sales_summary(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_report_sales_trend(date, date, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_report_product_sales(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_report_inventory_summary() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_report_ingredient_movements_summary(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_report_production_summary(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_report_production_trend(date, date, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_report_production_consumption(date, date) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_report_sales_summary(date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_report_sales_trend(date, date, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_report_product_sales(date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_report_inventory_summary() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_report_ingredient_movements_summary(date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_report_production_summary(date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_report_production_trend(date, date, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_report_production_consumption(date, date) TO authenticated, service_role;
