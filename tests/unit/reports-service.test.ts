import { beforeEach, describe, expect, it, vi } from "vitest";

const createSupabaseServerClientMock = vi.fn();
const assertAllowedRolesMock = vi.fn();

vi.mock("server-only", () => ({}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: () => createSupabaseServerClientMock(),
}));

vi.mock("@/lib/auth/server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth/server")>(
    "@/lib/auth/server"
  );
  return {
    ...actual,
    assertAllowedRoles: (roles: readonly string[]) =>
      assertAllowedRolesMock(roles),
  };
});

import { AuthorizationError } from "@/lib/auth/server";
import {
  getIngredientMovementSummary,
  getInventorySummary,
  getProductSales,
  getProductionConsumption,
  getProductionSummary,
  getProductionTrend,
  getSalesSummary,
  getSalesTrend,
} from "@/services/reports";

const ACTIVE_OWNER = {
  id: "owner-1",
  email: "owner@stockwise.local",
  fullName: "Bakery Owner",
  role: "owner" as const,
  status: "active" as const,
};

const VALID_RANGE = { startDate: "2025-07-01", endDate: "2025-07-31" };

beforeEach(() => {
  vi.resetAllMocks();
});

describe("Reporting Service — RPC Mapping & Typed Responses (All 8 RPCs)", () => {
  it("maps getSalesSummary to get_report_sales_summary with exact date params", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(ACTIVE_OWNER);
    const rpc = vi.fn().mockResolvedValueOnce({
      data: [
        {
          total_revenue: 130000,
          total_cogs: 65000,
          estimated_gross_profit: 65000,
          estimated_gross_margin_pct: 50,
          completed_transactions: 2,
          average_transaction_value: 65000,
          units_sold: 6,
        },
      ],
      error: null,
    });
    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const res = await getSalesSummary(VALID_RANGE);

    expect(assertAllowedRolesMock).toHaveBeenCalledWith(["owner"]);
    expect(rpc).toHaveBeenCalledWith("get_report_sales_summary", {
      p_start_date: "2025-07-01",
      p_end_date: "2025-07-31",
    });
    expect(res.error).toBeNull();
    expect(res.data?.estimated_gross_profit).toBe(65000);
    expect(res.data?.units_sold).toBe(6);
  });

  it("maps getSalesTrend to get_report_sales_trend with default 'day' and explicit granularity", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(ACTIVE_OWNER);
    const rpc = vi.fn().mockResolvedValueOnce({
      data: [
        {
          bucket_date: "2025-07-01",
          revenue: 70000,
          cogs: 35000,
          estimated_gross_profit: 35000,
          transaction_count: 1,
        },
      ],
      error: null,
    });
    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const res = await getSalesTrend(VALID_RANGE);

    expect(rpc).toHaveBeenCalledWith("get_report_sales_trend", {
      p_start_date: "2025-07-01",
      p_end_date: "2025-07-31",
      p_granularity: "day",
    });
    expect(res.error).toBeNull();
    expect(res.data).toHaveLength(1);
  });

  it("maps getProductSales to get_report_product_sales", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(ACTIVE_OWNER);
    const rpc = vi.fn().mockResolvedValueOnce({
      data: [
        {
          product_id: "p-1",
          product_code: "PRD-01",
          product_name: "Croissant",
          is_active: true,
          quantity_sold: 10,
          revenue: 240000,
          cogs: 120000,
          estimated_gross_profit: 120000,
          estimated_gross_margin_pct: 50,
          transaction_count: 4,
        },
      ],
      error: null,
    });
    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const res = await getProductSales(VALID_RANGE);

    expect(rpc).toHaveBeenCalledWith("get_report_product_sales", {
      p_start_date: "2025-07-01",
      p_end_date: "2025-07-31",
    });
    expect(res.error).toBeNull();
    expect(res.data?.[0]?.product_code).toBe("PRD-01");
  });

  it("maps getInventorySummary to get_report_inventory_summary and parses JSONB stock arrays", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(ACTIVE_OWNER);
    const rpc = vi.fn().mockResolvedValueOnce({
      data: [
        {
          active_ingredient_count: 2,
          low_stock_ingredient_count: 1,
          critical_ingredient_count: 0,
          active_product_count: 1,
          low_stock_product_count: 0,
          critical_product_count: 0,
          total_product_units_on_hand: 15,
          ingredient_inventory_valuation: 50000,
          product_inventory_valuation: 120000,
          total_inventory_valuation: 170000,
          ingredient_stock_items: [
            {
              ingredient_id: "ing-1",
              code: "ING-FLOUR",
              name: "Flour",
              base_unit: "g",
              is_active: true,
              quantity_on_hand: 2000,
              min_stock_threshold: 1000,
              stock_status: "normal",
              total_value: 50000,
              weighted_avg_unit_cost: 25,
            },
          ],
          product_stock_items: [
            {
              product_id: "prd-1",
              code: "PRD-BREAD",
              name: "Bread",
              is_active: true,
              quantity_on_hand: 15,
              min_stock_threshold: 5,
              stock_status: "normal",
              selling_price: 20000,
              total_value: 120000,
              weighted_avg_unit_cost: 8000,
            },
          ],
        },
      ],
      error: null,
    });
    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const res = await getInventorySummary();

    expect(rpc).toHaveBeenCalledWith("get_report_inventory_summary");
    expect(res.error).toBeNull();
    expect(res.data?.total_inventory_valuation).toBe(170000);
    expect(res.data?.ingredient_stock_items[0]?.base_unit).toBe("g");
    expect(res.data?.product_stock_items[0]?.quantity_on_hand).toBe(15);
  });

  it("maps getIngredientMovementSummary to get_report_ingredient_movements_summary", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(ACTIVE_OWNER);
    const rpc = vi.fn().mockResolvedValueOnce({
      data: [
        {
          movement_type: "stock_in",
          event_count: 2,
          total_value_change: 80000,
          total_abs_value: 80000,
        },
      ],
      error: null,
    });
    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const res = await getIngredientMovementSummary(VALID_RANGE);

    expect(rpc).toHaveBeenCalledWith("get_report_ingredient_movements_summary", {
      p_start_date: "2025-07-01",
      p_end_date: "2025-07-31",
    });
    expect(res.error).toBeNull();
    expect(res.data?.[0]?.movement_type).toBe("stock_in");
  });

  it("maps getProductionSummary to get_report_production_summary and parses product_breakdown", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(ACTIVE_OWNER);
    const rpc = vi.fn().mockResolvedValueOnce({
      data: [
        {
          total_batches: 2,
          total_units_produced: 20,
          total_production_cost: 200000,
          average_unit_cost: 10000,
          product_breakdown: [
            {
              product_id: "prd-1",
              product_code: "PRD-BREAD",
              product_name: "Bread",
              is_active: true,
              batch_count: 2,
              units_produced: 20,
              total_cost: 200000,
              average_unit_cost: 10000,
            },
          ],
        },
      ],
      error: null,
    });
    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const res = await getProductionSummary(VALID_RANGE);

    expect(rpc).toHaveBeenCalledWith("get_report_production_summary", {
      p_start_date: "2025-07-01",
      p_end_date: "2025-07-31",
    });
    expect(res.error).toBeNull();
    expect(res.data?.product_breakdown[0]?.units_produced).toBe(20);
  });

  it("maps getProductionTrend to get_report_production_trend with explicit month granularity", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(ACTIVE_OWNER);
    const rpc = vi.fn().mockResolvedValueOnce({
      data: [
        {
          bucket_date: "2025-07-01",
          batch_count: 2,
          units_produced: 20,
          production_cost: 200000,
        },
      ],
      error: null,
    });
    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const res = await getProductionTrend({
      ...VALID_RANGE,
      granularity: "month",
    });

    expect(rpc).toHaveBeenCalledWith("get_report_production_trend", {
      p_start_date: "2025-07-01",
      p_end_date: "2025-07-31",
      p_granularity: "month",
    });
    expect(res.error).toBeNull();
    expect(res.data?.[0]?.batch_count).toBe(2);
  });

  it("maps getProductionConsumption to get_report_production_consumption", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(ACTIVE_OWNER);
    const rpc = vi.fn().mockResolvedValueOnce({
      data: [
        {
          ingredient_id: "ing-1",
          ingredient_code: "ING-FLOUR",
          ingredient_name: "Flour",
          base_unit: "g",
          is_active: true,
          total_consumed_quantity: 1500,
          total_cost: 30000,
          production_batch_count: 2,
        },
      ],
      error: null,
    });
    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const res = await getProductionConsumption(VALID_RANGE);

    expect(rpc).toHaveBeenCalledWith("get_report_production_consumption", {
      p_start_date: "2025-07-01",
      p_end_date: "2025-07-31",
    });
    expect(res.error).toBeNull();
    expect(res.data?.[0]?.total_consumed_quantity).toBe(1500);
  });
});

describe("Reporting Service — Authorization, Validation & Error Boundaries", () => {
  it("denies Cashier, Production Staff, Inactive Owner, and Unauthenticated users without executing RPCs", async () => {
    const scenarios: Array<{
      label: string;
      authError: AuthorizationError;
      expectedCode: string;
    }> = [
      {
        label: "Cashier / Production Staff",
        authError: new AuthorizationError("FORBIDDEN", "Forbidden"),
        expectedCode: "FORBIDDEN",
      },
      {
        label: "Inactive Owner",
        authError: new AuthorizationError(
          "PROFILE_UNAVAILABLE",
          "Account inactive"
        ),
        expectedCode: "PROFILE_UNAVAILABLE",
      },
      {
        label: "Unauthenticated",
        authError: new AuthorizationError("UNAUTHENTICATED", "No session"),
        expectedCode: "UNAUTHENTICATED",
      },
    ];

    for (const scenario of scenarios) {
      vi.clearAllMocks();
      assertAllowedRolesMock.mockRejectedValueOnce(scenario.authError);
      const rpc = vi.fn();
      createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

      const res = await getSalesSummary(VALID_RANGE);

      expect(res.data).toBeNull();
      expect(res.error?.code).toBe(scenario.expectedCode);
      expect(rpc).not.toHaveBeenCalled();
      expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
    }
  });

  it("rejects invalid date ranges and invalid granularities before invoking Supabase RPC", async () => {
    assertAllowedRolesMock.mockResolvedValue(ACTIVE_OWNER);
    const rpc = vi.fn();
    createSupabaseServerClientMock.mockResolvedValue({ rpc });

    const inverted = await getSalesSummary({
      startDate: "2025-08-10",
      endDate: "2025-08-01",
    });
    expect(inverted.data).toBeNull();
    expect(inverted.error?.code).toBe("VALIDATION_ERROR");

    const badGranularity = await getSalesTrend({
      ...VALID_RANGE,
      granularity: "year",
    });
    expect(badGranularity.data).toBeNull();
    expect(badGranularity.error?.code).toBe("VALIDATION_ERROR");

    expect(rpc).not.toHaveBeenCalled();
  });

  it("maps PostgreSQL 42501, 22023, generic DB errors, and thrown exceptions without leaking raw SQL", async () => {
    assertAllowedRolesMock.mockResolvedValue(ACTIVE_OWNER);
    const rpc = vi.fn();
    createSupabaseServerClientMock.mockResolvedValue({ rpc });

    rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "42501", message: "Forbidden: active owner role required" },
    });
    const forbidden = await getProductSales(VALID_RANGE);
    expect(forbidden.error?.code).toBe("FORBIDDEN");

    rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "22023", message: "Date range cannot exceed 366 days." },
    });
    const badParam = await getProductionSummary(VALID_RANGE);
    expect(badParam.error?.code).toBe("VALIDATION_ERROR");

    rpc.mockResolvedValueOnce({
      data: null,
      error: {
        code: "XX000",
        message: "relation public.sales internal SQL stack detail",
      },
    });
    const dbErr = await getIngredientMovementSummary(VALID_RANGE);
    expect(dbErr.error?.code).toBe("DATABASE_ERROR");
    expect(dbErr.error?.message).not.toContain("public.sales");

    rpc.mockRejectedValueOnce(new Error("ECONNREFUSED 127.0.0.1:55322"));
    const unexpected = await getProductionConsumption(VALID_RANGE);
    expect(unexpected.error?.code).toBe("INTERNAL_ERROR");
    expect(unexpected.error?.message).not.toContain("55322");
  });
});
