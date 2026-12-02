import { beforeEach, describe, expect, it, vi } from "vitest";

const assertAllowedRolesMock = vi.fn();
const getSalesSummaryMock = vi.fn();
const getSalesTrendMock = vi.fn();
const getInventorySummaryMock = vi.fn();
const getProductionSummaryMock = vi.fn();
const listSalesHistoryMock = vi.fn();
const listSellableProductsMock = vi.fn();
const listProductionHistoryMock = vi.fn();
const listIngredientsMock = vi.fn();
const listProductsMock = vi.fn();

vi.mock("server-only", () => ({}));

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

vi.mock("@/services/reports", () => ({
  getSalesSummary: (req: unknown) => getSalesSummaryMock(req),
  getSalesTrend: (req: unknown) => getSalesTrendMock(req),
  getInventorySummary: () => getInventorySummaryMock(),
  getProductionSummary: (req: unknown) => getProductionSummaryMock(req),
}));

vi.mock("@/services/sales", () => ({
  listSalesHistory: (req: unknown) => listSalesHistoryMock(req),
  listSellableProducts: () => listSellableProductsMock(),
}));

vi.mock("@/services/production", () => ({
  listProductionHistory: (req: unknown) => listProductionHistoryMock(req),
}));

vi.mock("@/services/ingredients", () => ({
  listIngredients: () => listIngredientsMock(),
}));

vi.mock("@/services/products", () => ({
  listProducts: () => listProductsMock(),
}));

import { AuthorizationError } from "@/lib/auth/server";
import {
  DASHBOARD_RECENT_LIMIT,
  getCashierDashboardData,
  getOwnerDashboardData,
  getProductionDashboardData,
} from "@/services/dashboard";

// Fixed UTC instant = 2025-07-02 00:30:00 WIB (Asia/Jakarta)
const FIXED_NOW = new Date("2025-07-01T17:30:00.000Z");

const OWNER_USER = {
  id: "owner-1",
  email: "owner@stockwise.local",
  fullName: "Bakery Owner",
  role: "owner" as const,
  status: "active" as const,
};

const PROD_USER = {
  id: "prod-1",
  email: "baker@stockwise.local",
  fullName: "Bakery Baker",
  role: "production_staff" as const,
  status: "active" as const,
};

const CASHIER_USER = {
  id: "cashier-1",
  email: "cashier@stockwise.local",
  fullName: "Bakery Cashier",
  role: "cashier" as const,
  status: "active" as const,
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("Dashboard Service — Owner Dashboard", () => {
  it("denies non-owner, inactive, and unauthenticated users before invoking any data loader", async () => {
    for (const authErr of [
      new AuthorizationError("FORBIDDEN", "Forbidden"),
      new AuthorizationError("PROFILE_UNAVAILABLE", "Inactive"),
      new AuthorizationError("UNAUTHENTICATED", "No session"),
    ]) {
      vi.resetAllMocks();
      assertAllowedRolesMock.mockRejectedValueOnce(authErr);

      const res = await getOwnerDashboardData(FIXED_NOW);

      expect(res.data).toBeNull();
      expect(res.error?.code).toBe(authErr.code);
      expect(getSalesSummaryMock).not.toHaveBeenCalled();
      expect(getInventorySummaryMock).not.toHaveBeenCalled();
      expect(listSalesHistoryMock).not.toHaveBeenCalled();
    }
  });

  it("loads all 6 Owner sections in parallel using WIB today date and bounded limits", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);
    getSalesSummaryMock.mockResolvedValueOnce({
      data: {
        total_revenue: 150000,
        total_cogs: 70000,
        estimated_gross_profit: 80000,
        estimated_gross_margin_pct: 53.33,
        completed_transactions: 3,
        average_transaction_value: 50000,
        units_sold: 8,
      },
      error: null,
    });
    getSalesTrendMock.mockResolvedValueOnce({
      data: [
        {
          bucket_date: "2025-07-02",
          revenue: 150000,
          cogs: 70000,
          estimated_gross_profit: 80000,
          transaction_count: 3,
        },
      ],
      error: null,
    });
    getInventorySummaryMock.mockResolvedValueOnce({
      data: {
        active_ingredient_count: 3,
        low_stock_ingredient_count: 2,
        critical_ingredient_count: 1,
        active_product_count: 2,
        low_stock_product_count: 1,
        critical_product_count: 0,
        total_product_units_on_hand: 15,
        ingredient_inventory_valuation: 50000,
        product_inventory_valuation: 120000,
        total_inventory_valuation: 170000,
        ingredient_stock_items: [
          {
            ingredient_id: "ing-1",
            code: "ING-EGG",
            name: "Eggs",
            base_unit: "pcs",
            is_active: true,
            quantity_on_hand: 0,
            min_stock_threshold: 10,
            stock_status: "critical",
            total_value: 0,
            weighted_avg_unit_cost: 0,
          },
          {
            ingredient_id: "ing-2",
            code: "ING-FLOUR",
            name: "Flour",
            base_unit: "g",
            is_active: true,
            quantity_on_hand: 5000,
            min_stock_threshold: 1000,
            stock_status: "normal",
            total_value: 50000,
            weighted_avg_unit_cost: 10,
          },
        ],
        product_stock_items: [
          {
            product_id: "prd-1",
            code: "PRD-01",
            name: "Croissant",
            is_active: true,
            quantity_on_hand: 3,
            min_stock_threshold: 5,
            stock_status: "low",
            selling_price: 24000,
            total_value: 36000,
            weighted_avg_unit_cost: 12000,
          },
        ],
      },
      error: null,
    });
    getProductionSummaryMock.mockResolvedValueOnce({
      data: {
        total_batches: 2,
        total_units_produced: 20,
        total_production_cost: 180000,
        average_unit_cost: 9000,
        product_breakdown: [],
      },
      error: null,
    });
    listSalesHistoryMock.mockResolvedValueOnce({
      data: {
        sales: [
          {
            id: "sale-1",
            reference_code: "SAL-001",
            sold_by: "cashier-1",
            sold_by_name: "Cashier",
            total_revenue: "50000",
            notes: null,
            sold_at: "2025-07-02T01:00:00Z",
            item_count: 2,
            items: [],
          },
        ],
        pagination: {
          page: 1,
          pageSize: 5,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
      error: null,
    });
    listProductionHistoryMock.mockResolvedValueOnce({
      data: {
        batches: [
          {
            id: "batch-1",
            reference_code: "PRD-B001",
            product_id: "prd-1",
            product_code: "PRD-01",
            product_name: "Croissant",
            quantity_produced: 10,
            produced_by: "prod-1",
            produced_by_name: "Baker",
            notes: null,
            produced_at: "2025-07-02T00:40:00Z",
            consumptions: [],
          },
        ],
        pagination: {
          page: 1,
          pageSize: 5,
          totalCount: 1,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
      error: null,
    });

    const res = await getOwnerDashboardData(FIXED_NOW);

    expect(assertAllowedRolesMock).toHaveBeenCalledWith(["owner"]);
    expect(res.error).toBeNull();
    expect(res.data?.todayIso).toBe("2025-07-02");
    expect(getSalesSummaryMock).toHaveBeenCalledWith({
      startDate: "2025-07-02",
      endDate: "2025-07-02",
    });
    expect(getSalesTrendMock).toHaveBeenCalledWith({
      startDate: "2025-06-26",
      endDate: "2025-07-02",
      granularity: "day",
    });
    expect(listSalesHistoryMock).toHaveBeenCalledWith({
      page: 1,
      pageSize: DASHBOARD_RECENT_LIMIT,
    });
    expect(listProductionHistoryMock).toHaveBeenCalledWith({
      page: 1,
      pageSize: DASHBOARD_RECENT_LIMIT,
    });
    expect(res.data?.todaySales.data?.estimated_gross_profit).toBe(80000);
    // Only non-normal active items appear in alert_ingredients
    expect(res.data?.inventoryHealth.data?.alert_ingredients).toHaveLength(1);
    expect(res.data?.inventoryHealth.data?.alert_ingredients[0]?.code).toBe(
      "ING-EGG"
    );
    expect(res.data?.recentSales.data).toHaveLength(1);
    expect(res.data?.recentProduction.data).toHaveLength(1);
  });

  it("isolates individual section failures so remaining Owner widgets still load cleanly", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);
    getSalesSummaryMock.mockResolvedValueOnce({
      data: null,
      error: { code: "DATABASE_ERROR", message: "Sales summary unavailable." },
    });
    getSalesTrendMock.mockRejectedValueOnce(new Error("transient timeout"));
    getInventorySummaryMock.mockResolvedValueOnce({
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
    });
    getProductionSummaryMock.mockResolvedValueOnce({
      data: {
        total_batches: 0,
        total_units_produced: 0,
        total_production_cost: 0,
        average_unit_cost: 0,
        product_breakdown: [],
      },
      error: null,
    });
    listSalesHistoryMock.mockResolvedValueOnce({
      data: {
        sales: [],
        pagination: {
          page: 1,
          pageSize: 5,
          totalCount: 0,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
      error: null,
    });
    listProductionHistoryMock.mockResolvedValueOnce({
      data: {
        batches: [],
        pagination: {
          page: 1,
          pageSize: 5,
          totalCount: 0,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
      error: null,
    });

    const res = await getOwnerDashboardData(FIXED_NOW);

    expect(res.error).toBeNull();
    expect(res.data?.todaySales.error).toBe("Sales summary unavailable.");
    expect(res.data?.salesTrend7d.error).toMatch(/unable to load/i);
    expect(res.data?.salesTrend7d.error).not.toContain("transient timeout");
    expect(res.data?.inventoryHealth.error).toBeNull();
    expect(res.data?.todayProduction.error).toBeNull();
    expect(res.data?.recentSales.data).toEqual([]);
  });
});

describe("Dashboard Service — Production Staff & Cashier Financial Isolation", () => {
  it("loads Production Staff dashboard strictly from operational services with ZERO financial fields", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(PROD_USER);
    listIngredientsMock.mockResolvedValueOnce({
      data: [
        {
          id: "ing-1",
          code: "ING-EGG",
          name: "Eggs",
          base_unit: "pcs",
          min_stock_threshold: "10",
          is_active: true,
          quantity_on_hand: "0",
          balance_updated_at: null,
          created_at: "",
          updated_at: "",
        },
        {
          id: "ing-2",
          code: "ING-MILK",
          name: "Milk",
          base_unit: "ml",
          min_stock_threshold: "500",
          is_active: true,
          quantity_on_hand: "200",
          balance_updated_at: null,
          created_at: "",
          updated_at: "",
        },
      ],
      error: null,
    });
    listProductsMock.mockResolvedValueOnce({
      data: [
        {
          id: "prd-1",
          code: "PRD-01",
          name: "Bread",
          description: null,
          selling_price: "18000",
          min_stock_threshold: 5,
          is_active: true,
          quantity_on_hand: 10,
          balance_updated_at: null,
          created_at: "",
          updated_at: "",
        },
      ],
      error: null,
    });
    listProductionHistoryMock.mockResolvedValueOnce({
      data: {
        batches: [],
        pagination: {
          page: 1,
          pageSize: 5,
          totalCount: 0,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
      error: null,
    });

    const res = await getProductionDashboardData(FIXED_NOW);

    expect(assertAllowedRolesMock).toHaveBeenCalledWith([
      "production_staff",
      "owner",
    ]);
    expect(getSalesSummaryMock).not.toHaveBeenCalled();
    expect(getInventorySummaryMock).not.toHaveBeenCalled();
    expect(getProductionSummaryMock).not.toHaveBeenCalled();
    expect(res.error).toBeNull();
    expect(res.data?.ingredientAlerts.data?.critical_stock_count).toBe(1);
    expect(res.data?.ingredientAlerts.data?.low_stock_count).toBe(2);
    expect(res.data?.productStock.data?.total_units_on_hand).toBe(10);

    // Assert zero financial/valuation/COGS keys exist anywhere in serialized DTO
    const serialized = JSON.stringify(res.data);
    expect(serialized).not.toMatch(
      /total_cogs|estimated_gross_profit|total_value|inventory_valuation|unit_cost|total_revenue/i
    );
  });

  it("denies Cashier from Production dashboard and loads Cashier dashboard with ZERO COGS or ingredients", async () => {
    assertAllowedRolesMock.mockRejectedValueOnce(
      new AuthorizationError("FORBIDDEN", "Forbidden")
    );
    const denied = await getProductionDashboardData(FIXED_NOW);
    expect(denied.data).toBeNull();
    expect(denied.error?.code).toBe("FORBIDDEN");

    assertAllowedRolesMock.mockResolvedValueOnce(CASHIER_USER);
    listSellableProductsMock.mockResolvedValueOnce({
      data: [
        {
          id: "prd-1",
          code: "PRD-01",
          name: "Bread",
          selling_price: "18000",
          quantity_on_hand: 8,
          is_active: true,
        },
        {
          id: "prd-2",
          code: "PRD-02",
          name: "Donut",
          selling_price: "12000",
          quantity_on_hand: 0,
          is_active: true,
        },
      ],
      error: null,
    });
    listSalesHistoryMock.mockResolvedValueOnce({
      data: {
        sales: [
          {
            id: "sale-1",
            reference_code: "SAL-001",
            sold_by: "cashier-1",
            sold_by_name: "Bakery Cashier",
            total_revenue: "36000",
            notes: null,
            sold_at: "2025-07-02T01:00:00Z",
            item_count: 2,
            items: [],
          },
        ],
        pagination: {
          page: 1,
          pageSize: 5,
          totalCount: 4,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        },
      },
      error: null,
    });

    const res = await getCashierDashboardData(FIXED_NOW);

    expect(assertAllowedRolesMock).toHaveBeenCalledWith(["cashier", "owner"]);
    expect(getSalesSummaryMock).not.toHaveBeenCalled();
    expect(getInventorySummaryMock).not.toHaveBeenCalled();
    expect(listIngredientsMock).not.toHaveBeenCalled();
    expect(res.error).toBeNull();
    expect(res.data?.sellableProducts.data?.in_stock_product_count).toBe(1);
    expect(res.data?.sellableProducts.data?.out_of_stock_product_count).toBe(1);
    expect(res.data?.recentOwnSales.data?.total_own_transactions).toBe(4);

    // Assert zero COGS, gross profit, valuation, or ingredient fields exist in DTO
    const serialized = JSON.stringify(res.data);
    expect(serialized).not.toMatch(
      /total_cogs|line_cogs|estimated_gross_profit|total_value|inventory_valuation|unit_cost|ingredient/i
    );
  });
});
