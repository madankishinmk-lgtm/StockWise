/**
 * StockWise — Shared TypeScript Types
 *
 * Domain and UI type definitions for Phase 1.
 * Financial and stock quantity fields use DecimalValue (string | number)
 * so future Phase 2+ Supabase PostgreSQL NUMERIC responses can be handled
 * without unsafe floating-point conversions.
 */

// ─────────────────────────────────────────────
// Precision Primitives
// ─────────────────────────────────────────────

/**
 * Compatible with PostgreSQL NUMERIC strings and numeric display values.
 * Complex decimal arithmetic will be introduced in Phase 2/3.
 */
export type DecimalValue = string | number;

// ─────────────────────────────────────────────
// User & Auth
// ─────────────────────────────────────────────

export type UserRole = "owner" | "production_staff" | "cashier";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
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
  /** Roles that can access this route. Enforced server-side starting Phase 2. */
  allowedRoles?: UserRole[];
  badge?: string;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

// ─────────────────────────────────────────────
// Ingredient Inventory (future Phase 2)
// ─────────────────────────────────────────────

export type UnitOfMeasure =
  | "g"
  | "kg"
  | "ml"
  | "L"
  | "pcs"
  | "dozen"
  | "tbsp"
  | "tsp";

export interface Ingredient {
  id: string;
  name: string;
  unit: UnitOfMeasure;
  quantity_on_hand: DecimalValue;
  reorder_threshold: DecimalValue;
  cost_per_unit: DecimalValue;
  supplier_name?: string;
  created_at: string;
  updated_at: string;
}

// ─────────────────────────────────────────────
// Products & Recipes (future Phase 2)
// ─────────────────────────────────────────────

export interface BakeryProduct {
  id: string;
  name: string;
  description?: string;
  selling_price: DecimalValue;
  quantity_in_stock: DecimalValue;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface RecipeIngredient {
  ingredient_id: string;
  ingredient_name: string;
  quantity_required: DecimalValue;
  unit: UnitOfMeasure;
}

export interface Recipe {
  id: string;
  product_id: string;
  product_name: string;
  yield_quantity: DecimalValue;
  ingredients: RecipeIngredient[];
  notes?: string;
  created_at: string;
  updated_at: string;
}

// ─────────────────────────────────────────────
// Production (future Phase 3)
// ─────────────────────────────────────────────

export interface ProductionBatch {
  id: string;
  recipe_id: string;
  product_id: string;
  product_name: string;
  quantity_produced: DecimalValue;
  recorded_by: string;
  notes?: string;
  created_at: string;
}

// ─────────────────────────────────────────────
// Sales / POS (future Phase 3)
// ─────────────────────────────────────────────

export interface SaleLineItem {
  product_id: string;
  product_name: string;
  quantity: DecimalValue;
  unit_price_at_sale: DecimalValue;
  cogs_per_unit_at_sale: DecimalValue;
  line_total: DecimalValue;
}

export interface SaleTransaction {
  id: string;
  items: SaleLineItem[];
  total_revenue: DecimalValue;
  total_cogs: DecimalValue;
  estimated_gross_profit: DecimalValue;
  recorded_by: string;
  created_at: string;
}

// ─────────────────────────────────────────────
// Dashboard / Reporting (future Phase 4)
// ─────────────────────────────────────────────

export interface DashboardMetrics {
  revenue_today: DecimalValue;
  revenue_this_month: DecimalValue;
  estimated_gross_profit_today: DecimalValue;
  estimated_gross_profit_this_month: DecimalValue;
  low_stock_ingredient_count: number;
  total_sales_today: number;
}

export interface LowStockItem {
  id: string;
  name: string;
  quantity_on_hand: DecimalValue;
  reorder_threshold: DecimalValue;
  unit: UnitOfMeasure;
}

export interface RecentTransaction {
  id: string;
  created_at: string;
  total_revenue: DecimalValue;
  item_count: number;
  recorded_by: string;
}

// ─────────────────────────────────────────────
// UI State
// ─────────────────────────────────────────────

export type AsyncStatus = "idle" | "loading" | "success" | "error";
