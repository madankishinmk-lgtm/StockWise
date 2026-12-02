import { beforeEach, describe, expect, it, vi } from "vitest";

const getSalesTrendMock = vi.fn();
const getProductionTrendMock = vi.fn();

vi.mock("server-only", () => ({}));

vi.mock("@/services/reports", () => ({
  getSalesTrend: (req: unknown) => getSalesTrendMock(req),
  getProductionTrend: (req: unknown) => getProductionTrendMock(req),
}));

import {
  fetchProductionTrendAction,
  fetchSalesTrendAction,
} from "@/app/actions/reports";
import {
  canAccessRoute,
  canViewFinancialData,
  filterNavigationForRole,
  ROUTE_PERMISSIONS,
} from "@/lib/auth/roles";
import { navigationGroups } from "@/lib/navigation";

beforeEach(() => {
  vi.resetAllMocks();
});

describe("Phase 5.5 Full-System RBAC & Route Permission Matrix Regression", () => {
  it("enforces exact route permissions across all 9 StockWise modules and nested paths", () => {
    const matrix: Array<{
      path: string;
      owner: boolean;
      production_staff: boolean;
      cashier: boolean;
    }> = [
      { path: "/dashboard", owner: true, production_staff: true, cashier: true },
      { path: "/ingredients", owner: true, production_staff: true, cashier: false },
      {
        path: "/ingredients/movements",
        owner: true,
        production_staff: true,
        cashier: false,
      },
      { path: "/products", owner: true, production_staff: true, cashier: true },
      { path: "/recipes", owner: true, production_staff: true, cashier: false },
      { path: "/production", owner: true, production_staff: true, cashier: false },
      { path: "/sales", owner: true, production_staff: false, cashier: true },
      { path: "/reports", owner: true, production_staff: false, cashier: false },
      { path: "/users", owner: true, production_staff: false, cashier: false },
    ];

    for (const row of matrix) {
      expect(canAccessRoute("owner", row.path)).toBe(row.owner);
      expect(canAccessRoute("production_staff", row.path)).toBe(
        row.production_staff
      );
      expect(canAccessRoute("cashier", row.path)).toBe(row.cashier);
      // Unknown/invalid roles always fail closed
      expect(canAccessRoute("admin", row.path)).toBe(false);
      expect(canAccessRoute(null, row.path)).toBe(false);
      expect(canAccessRoute(undefined, row.path)).toBe(false);
    }
  });

  it("keeps sidebar navigation strictly aligned with ROUTE_PERMISSIONS for every role", () => {
    const roles = ["owner", "production_staff", "cashier"] as const;
    for (const role of roles) {
      const visibleGroups = filterNavigationForRole(navigationGroups, role);
      const visibleHrefs = visibleGroups.flatMap((g) =>
        g.items.map((item) => item.href)
      );

      for (const href of visibleHrefs) {
        expect(canAccessRoute(role, href)).toBe(true);
      }
      if (role !== "owner") {
        expect(visibleHrefs).not.toContain("/reports");
        expect(visibleHrefs).not.toContain("/users");
      }
      if (role === "cashier") {
        expect(visibleHrefs).not.toContain("/ingredients");
        expect(visibleHrefs).not.toContain("/recipes");
        expect(visibleHrefs).not.toContain("/production");
      }
      if (role === "production_staff") {
        expect(visibleHrefs).not.toContain("/sales");
      }
    }

    expect(Object.keys(ROUTE_PERMISSIONS)).toHaveLength(8);
  });

  it("restricts financial data visibility strictly to active owners", () => {
    expect(canViewFinancialData("owner")).toBe(true);
    expect(canViewFinancialData("production_staff")).toBe(false);
    expect(canViewFinancialData("cashier")).toBe(false);
    expect(canViewFinancialData("superadmin")).toBe(false);
    expect(canViewFinancialData(undefined)).toBe(false);
  });
});

describe("Phase 5.5 Reports Server Actions Boundary Regression", () => {
  it("delegates fetchSalesTrendAction and fetchProductionTrendAction strictly to Owner-gated services", async () => {
    const req = {
      startDate: "2025-07-01",
      endDate: "2025-07-31",
      granularity: "week",
    };

    getSalesTrendMock.mockResolvedValueOnce({
      data: [
        {
          bucket_date: "2025-07-01",
          revenue: 100000,
          cogs: 50000,
          estimated_gross_profit: 50000,
          transaction_count: 2,
        },
      ],
      error: null,
    });

    const salesRes = await fetchSalesTrendAction(req);
    expect(getSalesTrendMock).toHaveBeenCalledWith(req);
    expect(salesRes.error).toBeNull();
    expect(salesRes.data).toHaveLength(1);

    getProductionTrendMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: "FORBIDDEN",
        message: "Only active owners can access financial and operational reports.",
      },
    });

    const prodRes = await fetchProductionTrendAction(req);
    expect(getProductionTrendMock).toHaveBeenCalledWith(req);
    expect(prodRes.data).toBeNull();
    expect(prodRes.error?.code).toBe("FORBIDDEN");
  });
});
