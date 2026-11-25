/**
 * StockWise — Shared Application Domain & UI TypeScript Types
 *
 * Kept intentionally separate from Supabase generated/schema types
 * (`src/types/database.ts`).
 *
 * Decimal Precision Policy (Phase 2A+):
 * - Do NOT perform IEEE-754 floating-point arithmetic on monetary or stock values.
 * - `DecimalString` enforces exact base-10 string representation at application
 *   and financial calculation boundaries (matching PostgreSQL NUMERIC).
 * - `DecimalValue` is preserved for display-only UI formatting compatibility.
 */

// ─────────────────────────────────────────────
// Precision Primitives
// ─────────────────────────────────────────────

/**
 * Exact base-10 decimal string representation used at application boundaries
 * where financial or inventory quantity precision matters (e.g., "18000.00", "120.000").
 */
export type DecimalString = string;

/**
 * Display-only union accepted by formatting helpers (e.g., formatCurrency).
 * Never use for financial arithmetic.
 */
export type DecimalValue = DecimalString | number;

// ─────────────────────────────────────────────
// User & Role Identifiers
// ─────────────────────────────────────────────

export type UserRole = "owner" | "production_staff" | "cashier";

export type AccountStatus = "active" | "inactive";

export interface Profile {
  id: string;
  full_name: string;
  role: UserRole;
  status: AccountStatus;
  created_at: string;
  updated_at: string;
}

/**
 * Application-level user view combining Supabase auth email with public.profiles.
 */
export interface User extends Profile {
  email: string;
}

// ─────────────────────────────────────────────
// Navigation & Icons
// ─────────────────────────────────────────────

export type NavIconName =
  | "dashboard"
  | "ingredients"
  | "products"
  | "recipes"
  | "production"
  | "sales"
  | "reports"
  | "users"
  | "revenue"
  | "profit"
  | "alert"
  | "box"
  | "info";

export interface NavItem {
  label: string;
  href: string;
  icon: NavIconName;
  /** Roles that can access this route. Enforced server-side starting Phase 2B. */
  allowedRoles?: UserRole[];
  badge?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

// ─────────────────────────────────────────────
// Master Data & Canonical Units (Phase 2A Schema)
// ─────────────────────────────────────────────

/**
 * Canonical raw ingredient base units enforced by PostgreSQL `public.base_unit`.
 */
export type BaseUnit = "g" | "ml" | "pcs";

/** @deprecated Prefer `BaseUnit` for database-backed ingredients. */
export type UnitOfMeasure = BaseUnit;

export interface Ingredient {
  id: string;
  code: string;
  name: string;
  base_unit: BaseUnit;
  min_stock_threshold: DecimalString;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  description: string | null;
  selling_price: DecimalString;
  min_stock_threshold: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

/** Backward-compatible alias for `Product`. */
export type BakeryProduct = Product;

export interface RecipeItem {
  id: string;
  product_id: string;
  ingredient_id: string;
  quantity_required: DecimalString;
  created_at: string;
  updated_at: string;
}

// ─────────────────────────────────────────────
// Inventory Balances & Movements (Separate Domains)
// ─────────────────────────────────────────────

export type IngredientMovementType =
  | "stock_in"
  | "production_consumption"
  | "adjustment_in"
  | "adjustment_out";

export type ProductMovementType =
  | "production_output"
  | "sale_deduction"
  | "adjustment_in"
  | "adjustment_out";

export interface IngredientStockBalanceOperational {
  ingredient_id: string;
  quantity_on_hand: DecimalString;
  updated_at: string;
}

export interface IngredientStockBalanceFinancial
  extends IngredientStockBalanceOperational {
  total_value: DecimalString;
  weighted_avg_unit_cost: DecimalString;
}

export interface ProductStockBalanceOperational {
  product_id: string;
  quantity_on_hand: number;
  updated_at: string;
}

export interface ProductStockBalanceFinancial
  extends ProductStockBalanceOperational {
  total_value: DecimalString;
  weighted_avg_unit_cost: DecimalString;
}

export interface IngredientMovementOperational {
  id: string;
  ingredient_id: string;
  movement_type: IngredientMovementType;
  quantity_change: DecimalString;
  quantity_before: DecimalString;
  quantity_after: DecimalString;
  reference_type: string | null;
  reference_id: string | null;
  performed_by: string;
  notes: string | null;
  moved_at: string;
}

export interface IngredientMovementFinancial
  extends IngredientMovementOperational {
  unit_cost_snapshot: DecimalString;
  value_change: DecimalString;
  value_before: DecimalString;
  value_after: DecimalString;
}

export interface ProductMovementOperational {
  id: string;
  product_id: string;
  movement_type: ProductMovementType;
  quantity_change: number;
  quantity_before: number;
  quantity_after: number;
  reference_type: string | null;
  reference_id: string | null;
  performed_by: string;
  notes: string | null;
  moved_at: string;
}

export interface ProductMovementFinancial extends ProductMovementOperational {
  unit_cost_snapshot: DecimalString;
  value_change: DecimalString;
  value_before: DecimalString;
  value_after: DecimalString;
}

// ─────────────────────────────────────────────
// Production (Phase 3 Execution)
// ─────────────────────────────────────────────

export interface ProductionBatchOperational {
  id: string;
  reference_code: string;
  product_id: string;
  quantity_produced: number;
  produced_by: string;
  notes: string | null;
  idempotency_key: string;
  produced_at: string;
}

export interface ProductionBatchFinancial extends ProductionBatchOperational {
  total_ingredient_cost: DecimalString;
  unit_cost_snapshot: DecimalString;
}

export interface ProductionConsumptionOperational {
  id: string;
  production_batch_id: string;
  ingredient_id: string;
  consumed_quantity: DecimalString;
  created_at: string;
}

export interface ProductionConsumptionFinancial
  extends ProductionConsumptionOperational {
  unit_cost_snapshot: DecimalString;
  total_cost: DecimalString;
}

// ─────────────────────────────────────────────
// Sales / POS (Phase 3 Execution)
// ─────────────────────────────────────────────

export interface SaleOperational {
  id: string;
  reference_code: string;
  sold_by: string;
  total_revenue: DecimalString;
  notes: string | null;
  idempotency_key: string;
  sold_at: string;
}

export interface SaleFinancial extends SaleOperational {
  total_cogs: DecimalString;
  /** Estimated gross profit = total_revenue - total_cogs (not net profit). */
  estimated_gross_profit: DecimalString;
}

export interface SaleItemOperational {
  id: string;
  sale_id: string;
  product_id: string;
  quantity_sold: number;
  unit_price_snapshot: DecimalString;
  line_revenue: DecimalString;
  created_at: string;
}

export interface SaleItemFinancial extends SaleItemOperational {
  unit_cost_snapshot: DecimalString;
  line_cogs: DecimalString;
  estimated_line_gross_profit: DecimalString;
}

// ─────────────────────────────────────────────
// Dashboard / Reporting (Phase 4)
// ─────────────────────────────────────────────

export interface DashboardMetrics {
  revenue_today: DecimalString;
  revenue_this_month: DecimalString;
  estimated_gross_profit_today: DecimalString;
  estimated_gross_profit_this_month: DecimalString;
  low_stock_ingredient_count: number;
  total_sales_today: number;
}

export interface LowStockItem {
  id: string;
  code: string;
  name: string;
  quantity_on_hand: DecimalString;
  min_stock_threshold: DecimalString;
  base_unit: BaseUnit;
}

export interface RecentTransaction {
  id: string;
  reference_code: string;
  sold_at: string;
  total_revenue: DecimalString;
  item_count: number;
  sold_by: string;
}

// ─────────────────────────────────────────────
// UI State
// ─────────────────────────────────────────────

export type AsyncStatus = "idle" | "loading" | "success" | "error";
