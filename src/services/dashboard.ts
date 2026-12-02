import "server-only";

import { AuthorizationError, assertAllowedRoles } from "@/lib/auth/server";
import {
  getJakartaTodayIsoDate,
  getPresetDateRange,
} from "@/lib/reports/dates";
import { getStockStatus } from "@/lib/utils";
import type { ServiceResult } from "@/services";
import { listIngredients } from "@/services/ingredients";
import { listProductionHistory } from "@/services/production";
import { listProducts } from "@/services/products";
import {
  getInventorySummary,
  getProductionSummary,
  getSalesSummary,
  getSalesTrend,
  type InventoryIngredientStockItem,
  type InventoryProductStockItem,
  type ProductionSummaryReport,
  type SalesSummaryReport,
  type SalesTrendPoint,
  type StockHealthStatus,
} from "@/services/reports";
import { listSalesHistory, listSellableProducts } from "@/services/sales";
import type { BaseUnit, DecimalString } from "@/types";

export const DASHBOARD_RECENT_LIMIT = 5;
export const DASHBOARD_ALERT_LIST_LIMIT = 8;

// ─────────────────────────────────────────────
// Shared Error & Section Wrapper Types
// ─────────────────────────────────────────────

export type DashboardErrorCode =
  | "UNAUTHENTICATED"
  | "PROFILE_UNAVAILABLE"
  | "FORBIDDEN"
  | "UNCONFIGURED"
  | "INTERNAL_ERROR";

export interface DashboardServiceError {
  code: DashboardErrorCode;
  message: string;
}

export interface DashboardServiceResult<T> extends ServiceResult<T> {
  data: T | null;
  error: DashboardServiceError | null;
}

export interface DashboardSection<T> {
  data: T | null;
  error: string | null;
}

// ─────────────────────────────────────────────
// Lean Operational Row DTOs (Zero Financial Costing)
// ─────────────────────────────────────────────

export interface DashboardRecentSale {
  id: string;
  reference_code: string;
  sold_by_name: string;
  total_revenue: DecimalString;
  item_count: number;
  sold_at: string;
}

export interface DashboardRecentBatch {
  id: string;
  reference_code: string;
  product_code: string;
  product_name: string;
  quantity_produced: number;
  produced_by_name: string;
  produced_at: string;
}

// ─────────────────────────────────────────────
// 1. Owner Dashboard DTO (Financial + Operational)
// ─────────────────────────────────────────────

export interface OwnerInventoryHealthSummary {
  active_ingredient_count: number;
  low_stock_ingredient_count: number;
  critical_ingredient_count: number;
  active_product_count: number;
  low_stock_product_count: number;
  critical_product_count: number;
  total_product_units_on_hand: number;
  ingredient_inventory_valuation: number;
  product_inventory_valuation: number;
  total_inventory_valuation: number;
  alert_ingredients: InventoryIngredientStockItem[];
  alert_products: InventoryProductStockItem[];
}

export interface OwnerDashboardData {
  todayIso: string;
  generatedAtIso: string;
  todaySales: DashboardSection<SalesSummaryReport>;
  salesTrend7d: DashboardSection<SalesTrendPoint[]>;
  inventoryHealth: DashboardSection<OwnerInventoryHealthSummary>;
  todayProduction: DashboardSection<ProductionSummaryReport>;
  recentSales: DashboardSection<DashboardRecentSale[]>;
  recentProduction: DashboardSection<DashboardRecentBatch[]>;
}

// ─────────────────────────────────────────────
// 2. Production Staff Dashboard DTO (Operational Only — ZERO Financials/Sales)
// ─────────────────────────────────────────────

export interface OperationalIngredientAlertItem {
  id: string;
  code: string;
  name: string;
  base_unit: BaseUnit;
  quantity_on_hand: DecimalString;
  min_stock_threshold: DecimalString;
  stock_status: StockHealthStatus;
}

export interface OperationalIngredientAlertSummary {
  active_ingredient_count: number;
  low_stock_count: number;
  critical_stock_count: number;
  alert_items: OperationalIngredientAlertItem[];
}

export interface OperationalProductStockItem {
  id: string;
  code: string;
  name: string;
  quantity_on_hand: number;
  min_stock_threshold: number;
  stock_status: StockHealthStatus;
}

export interface OperationalProductStockSummary {
  active_product_count: number;
  total_units_on_hand: number;
  low_stock_count: number;
  critical_stock_count: number;
  items: OperationalProductStockItem[];
}

export interface ProductionDashboardData {
  todayIso: string;
  generatedAtIso: string;
  ingredientAlerts: DashboardSection<OperationalIngredientAlertSummary>;
  productStock: DashboardSection<OperationalProductStockSummary>;
  recentProduction: DashboardSection<DashboardRecentBatch[]>;
}

// ─────────────────────────────────────────────
// 3. Cashier Dashboard DTO (Operational Only — ZERO COGS/Valuation/Ingredients)
// ─────────────────────────────────────────────

export interface CashierSellableProductItem {
  id: string;
  code: string;
  name: string;
  selling_price: DecimalString;
  quantity_on_hand: number;
}

export interface CashierProductAvailabilitySummary {
  active_product_count: number;
  in_stock_product_count: number;
  out_of_stock_product_count: number;
  total_units_available: number;
  items: CashierSellableProductItem[];
}

export interface CashierRecentSalesSummary {
  total_own_transactions: number;
  recent_sales: DashboardRecentSale[];
}

export interface CashierDashboardData {
  todayIso: string;
  generatedAtIso: string;
  sellableProducts: DashboardSection<CashierProductAvailabilitySummary>;
  recentOwnSales: DashboardSection<CashierRecentSalesSummary>;
}

// ─────────────────────────────────────────────
// Internal Helpers
// ─────────────────────────────────────────────

function mapAuthError(err: AuthorizationError): DashboardServiceError {
  switch (err.code) {
    case "UNAUTHENTICATED":
      return {
        code: "UNAUTHENTICATED",
        message: "Authentication is required to view the dashboard.",
      };
    case "PROFILE_UNAVAILABLE":
      return {
        code: "PROFILE_UNAVAILABLE",
        message: "Your account does not have active application access.",
      };
    case "UNCONFIGURED":
      return {
        code: "UNCONFIGURED",
        message: "Dashboard service is not configured.",
      };
    case "FORBIDDEN":
    default:
      return {
        code: "FORBIDDEN",
        message: "You do not have permission to access this dashboard view.",
      };
  }
}

async function safeSection<T>(
  loader: () => Promise<DashboardSection<T>>,
  fallbackMessage: string
): Promise<DashboardSection<T>> {
  try {
    return await loader();
  } catch {
    return { data: null, error: fallbackMessage };
  }
}

function stockStatusOrder(status: StockHealthStatus): number {
  if (status === "critical") return 0;
  if (status === "low") return 1;
  return 2;
}

// ─────────────────────────────────────────────
// Role-Scoped Dashboard Loaders
// ─────────────────────────────────────────────

/**
 * Loads the live Owner operational & financial dashboard in parallel.
 * Reuses Phase 5.1–5.2 reporting RPCs for 100% consistency with `/reports`.
 */
export async function getOwnerDashboardData(
  now: Date = new Date()
): Promise<DashboardServiceResult<OwnerDashboardData>> {
  try {
    await assertAllowedRoles(["owner"]);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { data: null, error: mapAuthError(err) };
    }
    return {
      data: null,
      error: {
        code: "INTERNAL_ERROR",
        message: "Unable to verify dashboard authorization.",
      },
    };
  }

  const todayIso = getJakartaTodayIsoDate(now);
  const last7Range = getPresetDateRange("last_7_days", todayIso);
  const todayRange = { startDate: todayIso, endDate: todayIso };

  const [
    todaySales,
    salesTrend7d,
    inventoryHealth,
    todayProduction,
    recentSales,
    recentProduction,
  ] = await Promise.all([
    safeSection<SalesSummaryReport>(async () => {
      const res = await getSalesSummary(todayRange);
      return res.error
        ? { data: null, error: res.error.message }
        : { data: res.data, error: null };
    }, "Unable to load today's sales summary."),

    safeSection<SalesTrendPoint[]>(async () => {
      const res = await getSalesTrend({ ...last7Range, granularity: "day" });
      return res.error
        ? { data: null, error: res.error.message }
        : { data: res.data ?? [], error: null };
    }, "Unable to load the 7-day sales trend."),

    safeSection<OwnerInventoryHealthSummary>(async () => {
      const res = await getInventorySummary();
      if (res.error || !res.data) {
        return {
          data: null,
          error: res.error?.message ?? "Unable to load inventory health.",
        };
      }
      const inv = res.data;
      const alertIngredients = inv.ingredient_stock_items
        .filter((i) => i.is_active && i.stock_status !== "normal")
        .slice(0, DASHBOARD_ALERT_LIST_LIMIT);
      const alertProducts = inv.product_stock_items
        .filter((p) => p.is_active && p.stock_status !== "normal")
        .slice(0, DASHBOARD_ALERT_LIST_LIMIT);

      return {
        data: {
          active_ingredient_count: inv.active_ingredient_count,
          low_stock_ingredient_count: inv.low_stock_ingredient_count,
          critical_ingredient_count: inv.critical_ingredient_count,
          active_product_count: inv.active_product_count,
          low_stock_product_count: inv.low_stock_product_count,
          critical_product_count: inv.critical_product_count,
          total_product_units_on_hand: inv.total_product_units_on_hand,
          ingredient_inventory_valuation: inv.ingredient_inventory_valuation,
          product_inventory_valuation: inv.product_inventory_valuation,
          total_inventory_valuation: inv.total_inventory_valuation,
          alert_ingredients: alertIngredients,
          alert_products: alertProducts,
        },
        error: null,
      };
    }, "Unable to load inventory health."),

    safeSection<ProductionSummaryReport>(async () => {
      const res = await getProductionSummary(todayRange);
      return res.error
        ? { data: null, error: res.error.message }
        : { data: res.data, error: null };
    }, "Unable to load today's production summary."),

    safeSection<DashboardRecentSale[]>(async () => {
      const res = await listSalesHistory({
        page: 1,
        pageSize: DASHBOARD_RECENT_LIMIT,
      });
      if (res.error || !res.data) {
        return {
          data: null,
          error: res.error?.message ?? "Unable to load recent sales.",
        };
      }
      return {
        data: res.data.sales.map((s) => ({
          id: s.id,
          reference_code: s.reference_code,
          sold_by_name: s.sold_by_name,
          total_revenue: s.total_revenue,
          item_count: s.item_count,
          sold_at: s.sold_at,
        })),
        error: null,
      };
    }, "Unable to load recent sales."),

    safeSection<DashboardRecentBatch[]>(async () => {
      const res = await listProductionHistory({
        page: 1,
        pageSize: DASHBOARD_RECENT_LIMIT,
      });
      if (res.error || !res.data) {
        return {
          data: null,
          error: res.error?.message ?? "Unable to load recent production.",
        };
      }
      return {
        data: res.data.batches.map((b) => ({
          id: b.id,
          reference_code: b.reference_code,
          product_code: b.product_code,
          product_name: b.product_name,
          quantity_produced: b.quantity_produced,
          produced_by_name: b.produced_by_name,
          produced_at: b.produced_at,
        })),
        error: null,
      };
    }, "Unable to load recent production batches."),
  ]);

  return {
    data: {
      todayIso,
      generatedAtIso: now.toISOString(),
      todaySales,
      salesTrend7d,
      inventoryHealth,
      todayProduction,
      recentSales,
      recentProduction,
    },
    error: null,
  };
}

/**
 * Loads the operational-only Production Staff dashboard.
 * Contains ZERO financial costing, COGS, revenue, or inventory valuation fields.
 */
export async function getProductionDashboardData(
  now: Date = new Date()
): Promise<DashboardServiceResult<ProductionDashboardData>> {
  try {
    await assertAllowedRoles(["production_staff", "owner"]);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { data: null, error: mapAuthError(err) };
    }
    return {
      data: null,
      error: {
        code: "INTERNAL_ERROR",
        message: "Unable to verify dashboard authorization.",
      },
    };
  }

  const todayIso = getJakartaTodayIsoDate(now);

  const [ingredientAlerts, productStock, recentProduction] = await Promise.all([
    safeSection<OperationalIngredientAlertSummary>(async () => {
      const res = await listIngredients();
      if (res.error || !res.data) {
        return {
          data: null,
          error: res.error?.message ?? "Unable to load ingredient alerts.",
        };
      }

      const active = res.data.filter((i) => i.is_active);
      const classified: OperationalIngredientAlertItem[] = active.map((i) => ({
        id: i.id,
        code: i.code,
        name: i.name,
        base_unit: i.base_unit,
        quantity_on_hand: i.quantity_on_hand,
        min_stock_threshold: i.min_stock_threshold,
        stock_status: getStockStatus(i.quantity_on_hand, i.min_stock_threshold),
      }));

      const alerts = classified
        .filter((item) => item.stock_status !== "normal")
        .sort(
          (a, b) =>
            stockStatusOrder(a.stock_status) -
              stockStatusOrder(b.stock_status) || a.name.localeCompare(b.name)
        );

      return {
        data: {
          active_ingredient_count: active.length,
          low_stock_count: alerts.length,
          critical_stock_count: alerts.filter(
            (i) => i.stock_status === "critical"
          ).length,
          alert_items: alerts.slice(0, DASHBOARD_ALERT_LIST_LIMIT),
        },
        error: null,
      };
    }, "Unable to load ingredient stock alerts."),

    safeSection<OperationalProductStockSummary>(async () => {
      const res = await listProducts();
      if (res.error || !res.data) {
        return {
          data: null,
          error: res.error?.message ?? "Unable to load finished-product stock.",
        };
      }

      const active = res.data.filter((p) => p.is_active);
      const items: OperationalProductStockItem[] = active
        .map((p) => ({
          id: p.id,
          code: p.code,
          name: p.name,
          quantity_on_hand: p.quantity_on_hand,
          min_stock_threshold: p.min_stock_threshold,
          stock_status: getStockStatus(p.quantity_on_hand, p.min_stock_threshold),
        }))
        .sort(
          (a, b) =>
            stockStatusOrder(a.stock_status) -
              stockStatusOrder(b.stock_status) || a.name.localeCompare(b.name)
        );

      const totalUnits = active.reduce((sum, p) => sum + p.quantity_on_hand, 0);
      const lowCount = items.filter((p) => p.stock_status !== "normal").length;
      const critCount = items.filter((p) => p.stock_status === "critical").length;

      return {
        data: {
          active_product_count: active.length,
          total_units_on_hand: totalUnits,
          low_stock_count: lowCount,
          critical_stock_count: critCount,
          items: items.slice(0, DASHBOARD_ALERT_LIST_LIMIT),
        },
        error: null,
      };
    }, "Unable to load finished-product stock."),

    safeSection<DashboardRecentBatch[]>(async () => {
      const res = await listProductionHistory({
        page: 1,
        pageSize: DASHBOARD_RECENT_LIMIT,
      });
      if (res.error || !res.data) {
        return {
          data: null,
          error: res.error?.message ?? "Unable to load recent production.",
        };
      }
      return {
        data: res.data.batches.map((b) => ({
          id: b.id,
          reference_code: b.reference_code,
          product_code: b.product_code,
          product_name: b.product_name,
          quantity_produced: b.quantity_produced,
          produced_by_name: b.produced_by_name,
          produced_at: b.produced_at,
        })),
        error: null,
      };
    }, "Unable to load recent production batches."),
  ]);

  return {
    data: {
      todayIso,
      generatedAtIso: now.toISOString(),
      ingredientAlerts,
      productStock,
      recentProduction,
    },
    error: null,
  };
}

/**
 * Loads the operational-only Cashier dashboard.
 * Contains ZERO COGS, gross profit, inventory valuation, or raw ingredient data.
 */
export async function getCashierDashboardData(
  now: Date = new Date()
): Promise<DashboardServiceResult<CashierDashboardData>> {
  try {
    await assertAllowedRoles(["cashier", "owner"]);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { data: null, error: mapAuthError(err) };
    }
    return {
      data: null,
      error: {
        code: "INTERNAL_ERROR",
        message: "Unable to verify dashboard authorization.",
      },
    };
  }

  const todayIso = getJakartaTodayIsoDate(now);

  const [sellableProducts, recentOwnSales] = await Promise.all([
    safeSection<CashierProductAvailabilitySummary>(async () => {
      const res = await listSellableProducts();
      if (res.error || !res.data) {
        return {
          data: null,
          error: res.error?.message ?? "Unable to load available products.",
        };
      }

      const items: CashierSellableProductItem[] = res.data.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        selling_price: p.selling_price,
        quantity_on_hand: p.quantity_on_hand,
      }));

      const inStock = items.filter((p) => p.quantity_on_hand > 0).length;
      const totalUnits = items.reduce((sum, p) => sum + p.quantity_on_hand, 0);

      return {
        data: {
          active_product_count: items.length,
          in_stock_product_count: inStock,
          out_of_stock_product_count: items.length - inStock,
          total_units_available: totalUnits,
          items: items.slice(0, DASHBOARD_ALERT_LIST_LIMIT),
        },
        error: null,
      };
    }, "Unable to load sellable product availability."),

    safeSection<CashierRecentSalesSummary>(async () => {
      const res = await listSalesHistory({
        page: 1,
        pageSize: DASHBOARD_RECENT_LIMIT,
      });
      if (res.error || !res.data) {
        return {
          data: null,
          error: res.error?.message ?? "Unable to load your recent sales.",
        };
      }

      return {
        data: {
          total_own_transactions: res.data.pagination.totalCount,
          recent_sales: res.data.sales.map((s) => ({
            id: s.id,
            reference_code: s.reference_code,
            sold_by_name: s.sold_by_name,
            total_revenue: s.total_revenue,
            item_count: s.item_count,
            sold_at: s.sold_at,
          })),
        },
        error: null,
      };
    }, "Unable to load your recent sales."),
  ]);

  return {
    data: {
      todayIso,
      generatedAtIso: now.toISOString(),
      sellableProducts,
      recentOwnSales,
    },
    error: null,
  };
}
