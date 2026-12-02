import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireRouteAccessMock = vi.fn();
const getOwnerDashboardDataMock = vi.fn();
const getProductionDashboardDataMock = vi.fn();
const getCashierDashboardDataMock = vi.fn();

vi.mock("server-only", () => ({}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: ReactNode;
    className?: string;
  }) => createElement("a", { href, ...props }, children),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/lib/auth/server", () => ({
  requireRouteAccess: (route: string) => requireRouteAccessMock(route),
}));

vi.mock("@/services/dashboard", () => ({
  getOwnerDashboardData: () => getOwnerDashboardDataMock(),
  getProductionDashboardData: () => getProductionDashboardDataMock(),
  getCashierDashboardData: () => getCashierDashboardDataMock(),
}));

import { DashboardContent } from "@/components/dashboard/DashboardContent";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("Dashboard UI Integration — Role Routing & Financial Isolation", () => {
  it("renders Owner dashboard, invokes only getOwnerDashboardData, and isolates partial section errors", async () => {
    requireRouteAccessMock.mockResolvedValueOnce({
      authorized: true,
      user: {
        id: "owner-1",
        email: "owner@stockwise.local",
        fullName: "Bakery Owner",
        role: "owner",
        status: "active",
      },
    });

    getOwnerDashboardDataMock.mockResolvedValueOnce({
      data: {
        todayIso: "2025-07-02",
        generatedAtIso: "2025-07-02T01:00:00.000Z",
        todaySales: {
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
        },
        salesTrend7d: { data: [], error: null },
        inventoryHealth: {
          data: {
            active_ingredient_count: 2,
            low_stock_ingredient_count: 1,
            critical_ingredient_count: 1,
            active_product_count: 1,
            low_stock_product_count: 0,
            critical_product_count: 0,
            total_product_units_on_hand: 12,
            ingredient_inventory_valuation: 40000,
            product_inventory_valuation: 120000,
            total_inventory_valuation: 160000,
            alert_ingredients: [
              {
                ingredient_id: "ing-1",
                code: "ING-EGG",
                name: "Fresh Eggs",
                base_unit: "pcs",
                is_active: true,
                quantity_on_hand: 0,
                min_stock_threshold: 10,
                stock_status: "critical",
                total_value: 0,
                weighted_avg_unit_cost: 0,
              },
            ],
            alert_products: [],
          },
          error: null,
        },
        todayProduction: {
          data: null,
          error: "Production summary temporarily unavailable.",
        },
        recentSales: {
          data: [
            {
              id: "sale-1",
              reference_code: "SAL-2025-001",
              sold_by_name: "Cashier A",
              total_revenue: "50000",
              item_count: 2,
              sold_at: "2025-07-02T01:00:00.000Z",
            },
          ],
          error: null,
        },
        recentProduction: { data: [], error: null },
      },
      error: null,
    });

    const html = renderToStaticMarkup(await DashboardContent());

    expect(requireRouteAccessMock).toHaveBeenCalledWith("/dashboard");
    expect(getOwnerDashboardDataMock).toHaveBeenCalledTimes(1);
    expect(getProductionDashboardDataMock).not.toHaveBeenCalled();
    expect(getCashierDashboardDataMock).not.toHaveBeenCalled();

    expect(html).toContain("Today&#x27;s Revenue (IDR)");
    expect(html).toContain("Today&#x27;s Est. Gross Profit");
    expect(html).toContain("excludes operating expenses");
    expect(html).toContain("Operational Stock Alert");
    expect(html).toContain("Fresh Eggs");
    expect(html).toContain("SAL-2025-001");
    expect(html).toContain("Production summary temporarily unavailable.");
    expect(html).toContain("/reports");
    expect(html).toContain("Updated 08:00:00 WIB");
    expect(html).toContain("Auto: On (60s)");
    expect(html).toContain(">Refresh<");
  });

  it("renders Production Staff operational dashboard and never invokes Owner loader or renders financial metrics", async () => {
    requireRouteAccessMock.mockResolvedValueOnce({
      authorized: true,
      user: {
        id: "prod-1",
        email: "baker@stockwise.local",
        fullName: "Bakery Baker",
        role: "production_staff",
        status: "active",
      },
    });

    getProductionDashboardDataMock.mockResolvedValueOnce({
      data: {
        todayIso: "2025-07-02",
        generatedAtIso: "2025-07-02T01:00:00.000Z",
        ingredientAlerts: {
          data: {
            active_ingredient_count: 2,
            low_stock_count: 1,
            critical_stock_count: 0,
            alert_items: [
              {
                id: "ing-1",
                code: "ING-MILK",
                name: "Full Cream Milk",
                base_unit: "ml",
                quantity_on_hand: "250",
                min_stock_threshold: "500",
                stock_status: "low",
              },
            ],
          },
          error: null,
        },
        productStock: {
          data: {
            active_product_count: 1,
            total_units_on_hand: 10,
            low_stock_count: 0,
            critical_stock_count: 0,
            items: [],
          },
          error: null,
        },
        recentProduction: { data: [], error: null },
      },
      error: null,
    });

    const html = renderToStaticMarkup(await DashboardContent());

    expect(getProductionDashboardDataMock).toHaveBeenCalledTimes(1);
    expect(getOwnerDashboardDataMock).not.toHaveBeenCalled();
    expect(getCashierDashboardDataMock).not.toHaveBeenCalled();

    expect(html).toContain("Low-Stock Raw Ingredients");
    expect(html).toContain("Full Cream Milk");
    expect(html).toContain("250 ml");
    expect(html).not.toContain("Est. Gross Profit");
    expect(html).not.toContain("Recorded COGS");
    expect(html).not.toContain("Inventory Valuation");
    expect(html).not.toContain("Today&#x27;s Revenue");
    expect(html).toContain("Updated 08:00:00 WIB");
    expect(html).toContain(">Refresh<");
  });

  it("renders Cashier dashboard with own sales & products only and zero COGS or raw ingredients", async () => {
    requireRouteAccessMock.mockResolvedValueOnce({
      authorized: true,
      user: {
        id: "cashier-1",
        email: "cashier@stockwise.local",
        fullName: "Bakery Cashier",
        role: "cashier",
        status: "active",
      },
    });

    getCashierDashboardDataMock.mockResolvedValueOnce({
      data: {
        todayIso: "2025-07-02",
        generatedAtIso: "2025-07-02T01:00:00.000Z",
        sellableProducts: {
          data: {
            active_product_count: 1,
            in_stock_product_count: 1,
            out_of_stock_product_count: 0,
            total_units_available: 15,
            items: [
              {
                id: "prd-1",
                code: "PRD-CROI",
                name: "Butter Croissant",
                selling_price: "24000",
                quantity_on_hand: 15,
              },
            ],
          },
          error: null,
        },
        recentOwnSales: {
          data: {
            total_own_transactions: 2,
            recent_sales: [],
          },
          error: null,
        },
      },
      error: null,
    });

    const html = renderToStaticMarkup(await DashboardContent());

    expect(getCashierDashboardDataMock).toHaveBeenCalledTimes(1);
    expect(getOwnerDashboardDataMock).not.toHaveBeenCalled();
    expect(getProductionDashboardDataMock).not.toHaveBeenCalled();

    expect(html).toContain("Sellable Products In Stock");
    expect(html).toContain("Butter Croissant");
    expect(html).toContain("No sales recorded yet");
    expect(html).not.toContain("Est. Gross Profit");
    expect(html).not.toContain("Recorded COGS");
    expect(html).not.toContain("Inventory Valuation");
    expect(html).not.toContain("Raw Ingredient");
    expect(html).toContain("Updated 08:00:00 WIB");
    expect(html).toContain(">Refresh<");
  });

  it("renders AccessDeniedState when route authorization fails without invoking any dashboard loader", async () => {
    requireRouteAccessMock.mockResolvedValueOnce({
      authorized: false,
      user: {
        id: "u-1",
        email: "user@stockwise.local",
        fullName: "User",
        role: "cashier",
        status: "active",
      },
    });

    const html = renderToStaticMarkup(await DashboardContent());

    expect(html).toContain("the Dashboard");
    expect(getOwnerDashboardDataMock).not.toHaveBeenCalled();
    expect(getProductionDashboardDataMock).not.toHaveBeenCalled();
    expect(getCashierDashboardDataMock).not.toHaveBeenCalled();
  });
});
