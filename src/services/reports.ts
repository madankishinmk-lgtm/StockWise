import "server-only";

import { AuthorizationError, assertAllowedRoles } from "@/lib/auth/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  validateIngredientMovementSummaryRequest,
  validateInventorySummaryRequest,
  validateProductSalesRequest,
  validateProductionConsumptionRequest,
  validateProductionSummaryRequest,
  validateProductionTrendRequest,
  validateSalesSummaryRequest,
  validateSalesTrendRequest,
  type RawDateRangeReportRequest,
  type RawInventorySummaryRequest,
  type RawTrendReportRequest,
  type ReportFieldErrors,
} from "@/lib/validations/reports";
import type { ServiceResult } from "@/services";
import type { BaseUnit } from "@/types";
import type { Database, Json } from "@/types/database";

// ─────────────────────────────────────────────
// Reporting Error & Result Types
// ─────────────────────────────────────────────

export type ReportErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "PROFILE_UNAVAILABLE"
  | "FORBIDDEN"
  | "UNCONFIGURED"
  | "DATABASE_ERROR"
  | "INTERNAL_ERROR";

export interface ReportServiceError {
  code: ReportErrorCode;
  message: string;
  fieldErrors?: ReportFieldErrors;
}

export interface ReportServiceResult<T> extends ServiceResult<T> {
  data: T | null;
  error: ReportServiceError | null;
}

// ─────────────────────────────────────────────
// Strongly Typed Report DTOs (Derived from Database RPCs)
// ─────────────────────────────────────────────

type ReportRpcFunctions = Database["public"]["Functions"];

export type SalesSummaryReport =
  ReportRpcFunctions["get_report_sales_summary"]["Returns"][number];

export type SalesTrendPoint =
  ReportRpcFunctions["get_report_sales_trend"]["Returns"][number];

export type ProductSalesReportRow =
  ReportRpcFunctions["get_report_product_sales"]["Returns"][number];

export type IngredientMovementSummaryRow =
  ReportRpcFunctions["get_report_ingredient_movements_summary"]["Returns"][number];

export type ProductionTrendPoint =
  ReportRpcFunctions["get_report_production_trend"]["Returns"][number];

export type ProductionConsumptionRow =
  ReportRpcFunctions["get_report_production_consumption"]["Returns"][number];

export type StockHealthStatus = "critical" | "low" | "normal";

export interface InventoryIngredientStockItem {
  ingredient_id: string;
  code: string;
  name: string;
  base_unit: BaseUnit;
  is_active: boolean;
  quantity_on_hand: number;
  min_stock_threshold: number;
  stock_status: StockHealthStatus;
  total_value: number;
  weighted_avg_unit_cost: number;
}

export interface InventoryProductStockItem {
  product_id: string;
  code: string;
  name: string;
  is_active: boolean;
  quantity_on_hand: number;
  min_stock_threshold: number;
  stock_status: StockHealthStatus;
  selling_price: number;
  total_value: number;
  weighted_avg_unit_cost: number;
}

type RawInventorySummaryRow =
  ReportRpcFunctions["get_report_inventory_summary"]["Returns"][number];

export interface InventorySummaryReport
  extends Omit<
    RawInventorySummaryRow,
    "ingredient_stock_items" | "product_stock_items"
  > {
  ingredient_stock_items: InventoryIngredientStockItem[];
  product_stock_items: InventoryProductStockItem[];
}

export interface ProductionProductBreakdownItem {
  product_id: string;
  product_code: string;
  product_name: string;
  is_active: boolean;
  batch_count: number;
  units_produced: number;
  total_cost: number;
  average_unit_cost: number;
}

type RawProductionSummaryRow =
  ReportRpcFunctions["get_report_production_summary"]["Returns"][number];

export interface ProductionSummaryReport
  extends Omit<RawProductionSummaryRow, "product_breakdown"> {
  product_breakdown: ProductionProductBreakdownItem[];
}

// ─────────────────────────────────────────────
// Safe JSONB Structural Parsers (Zero `any`)
// ─────────────────────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toSafeNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return 0;
}

function isBaseUnit(value: unknown): value is BaseUnit {
  return value === "g" || value === "ml" || value === "pcs";
}

function isStockHealthStatus(value: unknown): value is StockHealthStatus {
  return value === "critical" || value === "low" || value === "normal";
}

function parseInventoryIngredientItems(
  raw: Json
): InventoryIngredientStockItem[] {
  if (!Array.isArray(raw)) return [];
  const items: InventoryIngredientStockItem[] = [];

  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    if (
      typeof entry.ingredient_id !== "string" ||
      typeof entry.code !== "string" ||
      typeof entry.name !== "string" ||
      !isBaseUnit(entry.base_unit) ||
      typeof entry.is_active !== "boolean" ||
      !isStockHealthStatus(entry.stock_status)
    ) {
      continue;
    }
    items.push({
      ingredient_id: entry.ingredient_id,
      code: entry.code,
      name: entry.name,
      base_unit: entry.base_unit,
      is_active: entry.is_active,
      quantity_on_hand: toSafeNumber(entry.quantity_on_hand),
      min_stock_threshold: toSafeNumber(entry.min_stock_threshold),
      stock_status: entry.stock_status,
      total_value: toSafeNumber(entry.total_value),
      weighted_avg_unit_cost: toSafeNumber(entry.weighted_avg_unit_cost),
    });
  }

  return items;
}

function parseInventoryProductItems(raw: Json): InventoryProductStockItem[] {
  if (!Array.isArray(raw)) return [];
  const items: InventoryProductStockItem[] = [];

  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    if (
      typeof entry.product_id !== "string" ||
      typeof entry.code !== "string" ||
      typeof entry.name !== "string" ||
      typeof entry.is_active !== "boolean" ||
      !isStockHealthStatus(entry.stock_status)
    ) {
      continue;
    }
    items.push({
      product_id: entry.product_id,
      code: entry.code,
      name: entry.name,
      is_active: entry.is_active,
      quantity_on_hand: toSafeNumber(entry.quantity_on_hand),
      min_stock_threshold: toSafeNumber(entry.min_stock_threshold),
      stock_status: entry.stock_status,
      selling_price: toSafeNumber(entry.selling_price),
      total_value: toSafeNumber(entry.total_value),
      weighted_avg_unit_cost: toSafeNumber(entry.weighted_avg_unit_cost),
    });
  }

  return items;
}

function parseProductionBreakdownItems(
  raw: Json
): ProductionProductBreakdownItem[] {
  if (!Array.isArray(raw)) return [];
  const items: ProductionProductBreakdownItem[] = [];

  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    if (
      typeof entry.product_id !== "string" ||
      typeof entry.product_code !== "string" ||
      typeof entry.product_name !== "string" ||
      typeof entry.is_active !== "boolean"
    ) {
      continue;
    }
    items.push({
      product_id: entry.product_id,
      product_code: entry.product_code,
      product_name: entry.product_name,
      is_active: entry.is_active,
      batch_count: toSafeNumber(entry.batch_count),
      units_produced: toSafeNumber(entry.units_produced),
      total_cost: toSafeNumber(entry.total_cost),
      average_unit_cost: toSafeNumber(entry.average_unit_cost),
    });
  }

  return items;
}

// ─────────────────────────────────────────────
// Centralized Authorization & Sanitized Error Mapping
// ─────────────────────────────────────────────

interface PostgresLikeError {
  code?: string;
  message?: string;
}

function mapAuthorizationError(err: AuthorizationError): ReportServiceError {
  switch (err.code) {
    case "UNAUTHENTICATED":
      return {
        code: "UNAUTHENTICATED",
        message: "Authentication is required to access reports.",
      };
    case "PROFILE_UNAVAILABLE":
      return {
        code: "PROFILE_UNAVAILABLE",
        message: "Your account does not have active application access.",
      };
    case "UNCONFIGURED":
      return {
        code: "UNCONFIGURED",
        message: "Reporting service is not configured.",
      };
    case "FORBIDDEN":
    default:
      return {
        code: "FORBIDDEN",
        message: "Only active owners can access financial and operational reports.",
      };
  }
}

function mapReportDatabaseError(
  error: PostgresLikeError,
  fallbackMessage: string
): ReportServiceError {
  const pgCode = error.code ?? "";
  const lowerMessage = (error.message ?? "").toLowerCase();

  if (pgCode === "42501" || lowerMessage.includes("forbidden")) {
    return {
      code: "FORBIDDEN",
      message: "Only active owners can access financial and operational reports.",
    };
  }

  if (pgCode === "22023") {
    return {
      code: "VALIDATION_ERROR",
      message: "Invalid reporting filter parameters.",
    };
  }

  return {
    code: "DATABASE_ERROR",
    message: fallbackMessage,
  };
}

async function authorizeOwnerAndGetClient(): Promise<
  | {
      ok: true;
      supabase: NonNullable<
        Awaited<ReturnType<typeof createSupabaseServerClient>>
      >;
    }
  | { ok: false; error: ReportServiceError }
> {
  try {
    await assertAllowedRoles(["owner"]);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { ok: false, error: mapAuthorizationError(err) };
    }
    return {
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "Unable to verify reporting authorization.",
      },
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      ok: false,
      error: {
        code: "UNCONFIGURED",
        message: "Database service is not configured.",
      },
    };
  }

  return { ok: true, supabase };
}

// ─────────────────────────────────────────────
// 8 Owner-Only Reporting Service Methods
// ─────────────────────────────────────────────

/**
 * 1. Sales KPI summary (`get_report_sales_summary`)
 */
export async function getSalesSummary(
  raw: RawDateRangeReportRequest
): Promise<ReportServiceResult<SalesSummaryReport>> {
  const auth = await authorizeOwnerAndGetClient();
  if (!auth.ok) return { data: null, error: auth.error };

  const validated = validateSalesSummaryRequest(raw);
  if (!validated.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: validated.error,
        fieldErrors: validated.fieldErrors,
      },
    };
  }

  try {
    const { data, error } = await auth.supabase.rpc("get_report_sales_summary", {
      p_start_date: validated.data.startDate,
      p_end_date: validated.data.endDate,
    });

    if (error) {
      return {
        data: null,
        error: mapReportDatabaseError(
          error,
          "Unable to load sales summary report."
        ),
      };
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row) {
      return {
        data: {
          total_revenue: 0,
          total_cogs: 0,
          estimated_gross_profit: 0,
          estimated_gross_margin_pct: 0,
          completed_transactions: 0,
          average_transaction_value: 0,
          units_sold: 0,
        },
        error: null,
      };
    }

    return { data: row, error: null };
  } catch {
    return {
      data: null,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred while loading the sales summary.",
      },
    };
  }
}

/**
 * 2. Gap-filled sales trend series (`get_report_sales_trend`)
 */
export async function getSalesTrend(
  raw: RawTrendReportRequest
): Promise<ReportServiceResult<SalesTrendPoint[]>> {
  const auth = await authorizeOwnerAndGetClient();
  if (!auth.ok) return { data: null, error: auth.error };

  const validated = validateSalesTrendRequest(raw);
  if (!validated.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: validated.error,
        fieldErrors: validated.fieldErrors,
      },
    };
  }

  try {
    const { data, error } = await auth.supabase.rpc("get_report_sales_trend", {
      p_start_date: validated.data.startDate,
      p_end_date: validated.data.endDate,
      p_granularity: validated.data.granularity,
    });

    if (error) {
      return {
        data: null,
        error: mapReportDatabaseError(
          error,
          "Unable to load sales trend report."
        ),
      };
    }

    return { data: Array.isArray(data) ? data : [], error: null };
  } catch {
    return {
      data: null,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred while loading sales trends.",
      },
    };
  }
}

/**
 * 3. Product sales rankings & performance (`get_report_product_sales`)
 */
export async function getProductSales(
  raw: RawDateRangeReportRequest
): Promise<ReportServiceResult<ProductSalesReportRow[]>> {
  const auth = await authorizeOwnerAndGetClient();
  if (!auth.ok) return { data: null, error: auth.error };

  const validated = validateProductSalesRequest(raw);
  if (!validated.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: validated.error,
        fieldErrors: validated.fieldErrors,
      },
    };
  }

  try {
    const { data, error } = await auth.supabase.rpc("get_report_product_sales", {
      p_start_date: validated.data.startDate,
      p_end_date: validated.data.endDate,
    });

    if (error) {
      return {
        data: null,
        error: mapReportDatabaseError(
          error,
          "Unable to load product sales report."
        ),
      };
    }

    return { data: Array.isArray(data) ? data : [], error: null };
  } catch {
    return {
      data: null,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred while loading product sales.",
      },
    };
  }
}

/**
 * 4. Point-in-time inventory summary & valuation (`get_report_inventory_summary`)
 */
export async function getInventorySummary(
  raw?: RawInventorySummaryRequest
): Promise<ReportServiceResult<InventorySummaryReport>> {
  const auth = await authorizeOwnerAndGetClient();
  if (!auth.ok) return { data: null, error: auth.error };

  const validated = validateInventorySummaryRequest(raw);
  if (!validated.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: validated.error,
        fieldErrors: validated.fieldErrors,
      },
    };
  }

  try {
    const { data, error } = await auth.supabase.rpc(
      "get_report_inventory_summary"
    );

    if (error) {
      return {
        data: null,
        error: mapReportDatabaseError(
          error,
          "Unable to load inventory summary report."
        ),
      };
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row) {
      return {
        data: {
          active_ingredient_count: 0,
          low_stock_ingredient_count: 0,
          critical_ingredient_count: 0,
          active_product_count: 0,
          low_stock_product_count: 0,
          critical_product_count: 0,
          total_product_units_on_hand: 0,
          ingredient_inventory_valuation: 0,
          product_inventory_valuation: 0,
          total_inventory_valuation: 0,
          ingredient_stock_items: [],
          product_stock_items: [],
        },
        error: null,
      };
    }

    return {
      data: {
        ...row,
        ingredient_stock_items: parseInventoryIngredientItems(
          row.ingredient_stock_items
        ),
        product_stock_items: parseInventoryProductItems(row.product_stock_items),
      },
      error: null,
    };
  } catch {
    return {
      data: null,
      error: {
        code: "INTERNAL_ERROR",
        message:
          "An unexpected error occurred while loading the inventory summary.",
      },
    };
  }
}

/**
 * 5. Ingredient movements summary by type (`get_report_ingredient_movements_summary`)
 */
export async function getIngredientMovementSummary(
  raw: RawDateRangeReportRequest
): Promise<ReportServiceResult<IngredientMovementSummaryRow[]>> {
  const auth = await authorizeOwnerAndGetClient();
  if (!auth.ok) return { data: null, error: auth.error };

  const validated = validateIngredientMovementSummaryRequest(raw);
  if (!validated.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: validated.error,
        fieldErrors: validated.fieldErrors,
      },
    };
  }

  try {
    const { data, error } = await auth.supabase.rpc(
      "get_report_ingredient_movements_summary",
      {
        p_start_date: validated.data.startDate,
        p_end_date: validated.data.endDate,
      }
    );

    if (error) {
      return {
        data: null,
        error: mapReportDatabaseError(
          error,
          "Unable to load ingredient movement summary report."
        ),
      };
    }

    return { data: Array.isArray(data) ? data : [], error: null };
  } catch {
    return {
      data: null,
      error: {
        code: "INTERNAL_ERROR",
        message:
          "An unexpected error occurred while loading ingredient movement summaries.",
      },
    };
  }
}

/**
 * 6. Production summary & per-product breakdown (`get_report_production_summary`)
 */
export async function getProductionSummary(
  raw: RawDateRangeReportRequest
): Promise<ReportServiceResult<ProductionSummaryReport>> {
  const auth = await authorizeOwnerAndGetClient();
  if (!auth.ok) return { data: null, error: auth.error };

  const validated = validateProductionSummaryRequest(raw);
  if (!validated.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: validated.error,
        fieldErrors: validated.fieldErrors,
      },
    };
  }

  try {
    const { data, error } = await auth.supabase.rpc(
      "get_report_production_summary",
      {
        p_start_date: validated.data.startDate,
        p_end_date: validated.data.endDate,
      }
    );

    if (error) {
      return {
        data: null,
        error: mapReportDatabaseError(
          error,
          "Unable to load production summary report."
        ),
      };
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row) {
      return {
        data: {
          total_batches: 0,
          total_units_produced: 0,
          total_production_cost: 0,
          average_unit_cost: 0,
          product_breakdown: [],
        },
        error: null,
      };
    }

    return {
      data: {
        ...row,
        product_breakdown: parseProductionBreakdownItems(row.product_breakdown),
      },
      error: null,
    };
  } catch {
    return {
      data: null,
      error: {
        code: "INTERNAL_ERROR",
        message:
          "An unexpected error occurred while loading the production summary.",
      },
    };
  }
}

/**
 * 7. Gap-filled production trend series (`get_report_production_trend`)
 */
export async function getProductionTrend(
  raw: RawTrendReportRequest
): Promise<ReportServiceResult<ProductionTrendPoint[]>> {
  const auth = await authorizeOwnerAndGetClient();
  if (!auth.ok) return { data: null, error: auth.error };

  const validated = validateProductionTrendRequest(raw);
  if (!validated.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: validated.error,
        fieldErrors: validated.fieldErrors,
      },
    };
  }

  try {
    const { data, error } = await auth.supabase.rpc(
      "get_report_production_trend",
      {
        p_start_date: validated.data.startDate,
        p_end_date: validated.data.endDate,
        p_granularity: validated.data.granularity,
      }
    );

    if (error) {
      return {
        data: null,
        error: mapReportDatabaseError(
          error,
          "Unable to load production trend report."
        ),
      };
    }

    return { data: Array.isArray(data) ? data : [], error: null };
  } catch {
    return {
      data: null,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred while loading production trends.",
      },
    };
  }
}

/**
 * 8. Production ingredient consumption (`get_report_production_consumption`)
 */
export async function getProductionConsumption(
  raw: RawDateRangeReportRequest
): Promise<ReportServiceResult<ProductionConsumptionRow[]>> {
  const auth = await authorizeOwnerAndGetClient();
  if (!auth.ok) return { data: null, error: auth.error };

  const validated = validateProductionConsumptionRequest(raw);
  if (!validated.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: validated.error,
        fieldErrors: validated.fieldErrors,
      },
    };
  }

  try {
    const { data, error } = await auth.supabase.rpc(
      "get_report_production_consumption",
      {
        p_start_date: validated.data.startDate,
        p_end_date: validated.data.endDate,
      }
    );

    if (error) {
      return {
        data: null,
        error: mapReportDatabaseError(
          error,
          "Unable to load production consumption report."
        ),
      };
    }

    return { data: Array.isArray(data) ? data : [], error: null };
  } catch {
    return {
      data: null,
      error: {
        code: "INTERNAL_ERROR",
        message:
          "An unexpected error occurred while loading production consumption.",
      },
    };
  }
}
