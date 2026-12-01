import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePathMock = vi.fn();
const createSupabaseServerClientMock = vi.fn();
const assertAllowedRolesMock = vi.fn();

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => revalidatePathMock(path),
}));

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
  getSaleDetail,
  listSalesHistory,
  listSellableProducts,
  recordSale,
} from "@/services/sales";
import { completeSaleAction } from "@/app/actions/sales";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const SALE_ID = "22222222-2222-4222-8222-222222222222";
const IDEM_KEY = "sale-33333333-3333-4333-8333-333333333333";

const CASHIER_USER = {
  id: "cashier-1",
  role: "cashier" as const,
  status: "active" as const,
};

const INITIAL_ACTION_STATE = {
  status: "idle" as const,
  message: null,
  fieldErrors: {},
  receipt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Sales Service — Operational Reads & Financial Isolation", () => {
  it("lists sellable products from products + v_product_stock_quantities with zero costing columns", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(CASHIER_USER);

    const queriedTables: string[] = [];
    const from = vi.fn((table: string) => {
      queriedTables.push(table);
      if (table === "products") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              order: vi.fn(async () => ({
                data: [
                  {
                    id: PRODUCT_ID,
                    code: "PRD-CROIS",
                    name: "Butter Croissant",
                    selling_price: 18000,
                    is_active: true,
                  },
                ],
                error: null,
              })),
            })),
          })),
        };
      }
      if (table === "v_product_stock_quantities") {
        return {
          select: vi.fn(async () => ({
            data: [{ product_id: PRODUCT_ID, quantity_on_hand: 15 }],
            error: null,
          })),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const res = await listSellableProducts();

    expect(assertAllowedRolesMock).toHaveBeenCalledWith(["owner", "cashier"]);
    expect(res.error).toBeNull();
    expect(res.data).toHaveLength(1);
    expect(res.data?.[0]).toMatchObject({
      code: "PRD-CROIS",
      selling_price: "18000",
      quantity_on_hand: 15,
    });
    expect(res.data?.[0]).not.toHaveProperty("total_value");
    expect(res.data?.[0]).not.toHaveProperty("unit_cost_snapshot");
    expect(queriedTables).not.toContain("product_stock_balances");
  });

  it("lists operational sales history from v_sales_operational with zero COGS exposure", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(CASHIER_USER);

    const from = vi.fn((table: string) => {
      if (table === "v_sales_operational") {
        return {
          select: vi.fn(() => ({
            order: vi.fn(() => ({
              order: vi.fn(() => ({
                range: vi.fn(async () => ({
                  data: [
                    {
                      id: SALE_ID,
                      reference_code: "SAL-20261201-ABCDEF123456",
                      sold_by: "cashier-1",
                      total_revenue: 36000,
                      notes: "Counter",
                      sold_at: "2026-12-01T10:00:00.000Z",
                    },
                  ],
                  error: null,
                  count: 1,
                })),
              })),
            })),
          })),
        };
      }
      if (table === "v_sale_items_operational") {
        return {
          select: vi.fn(() => ({
            in: vi.fn(async () => ({
              data: [
                {
                  id: "si-1",
                  sale_id: SALE_ID,
                  product_id: PRODUCT_ID,
                  quantity_sold: 2,
                  unit_price_snapshot: 18000,
                  line_revenue: 36000,
                },
              ],
              error: null,
            })),
          })),
        };
      }
      if (table === "products") {
        return {
          select: vi.fn(async () => ({
            data: [
              { id: PRODUCT_ID, code: "PRD-CROIS", name: "Butter Croissant" },
            ],
            error: null,
          })),
        };
      }
      if (table === "profiles") {
        return {
          select: vi.fn(() => ({
            in: vi.fn(async () => ({
              data: [{ id: "cashier-1", full_name: "Front Cashier" }],
              error: null,
            })),
          })),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const res = await listSalesHistory({ page: "1" });
    expect(res.error).toBeNull();
    expect(res.data?.sales).toHaveLength(1);
    const sale = res.data?.sales[0];
    expect(sale).toMatchObject({
      reference_code: "SAL-20261201-ABCDEF123456",
      total_revenue: "36000",
      item_count: 2,
      sold_by_name: "Front Cashier",
    });
    expect(sale).not.toHaveProperty("total_cogs");
    expect(sale).not.toHaveProperty("estimated_gross_profit");
    expect(sale?.items[0]).not.toHaveProperty("line_cogs");
    expect(sale?.items[0]).not.toHaveProperty("unit_cost_snapshot");
  });

  it("rejects invalid sale ID in getSaleDetail without querying Supabase", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(CASHIER_USER);

    const res = await getSaleDetail("bad-id");
    expect(res.data).toBeNull();
    expect(res.error?.code).toBe("INVALID_ID");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });
});

describe("Sales Service & Server Action — complete_sale RPC", () => {
  it("completes a sale via complete_sale RPC and revalidates /sales and /products", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(CASHIER_USER);

    const rpc = vi.fn(async () => ({
      data: [
        {
          sale_id: SALE_ID,
          reference_code: "SAL-20261201-ABCDEF123456",
          sold_by: "cashier-1",
          total_revenue: 36000,
          notes: "Takeaway",
          sold_at: "2026-12-01T10:00:00.000Z",
          was_duplicate: false,
        },
      ],
      error: null,
    }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const formData = new FormData();
    formData.set(
      "items_json",
      JSON.stringify([{ product_id: PRODUCT_ID, quantity_sold: 2 }])
    );
    formData.set("idempotency_key", IDEM_KEY);
    formData.set("notes", "Takeaway");

    const state = await completeSaleAction(INITIAL_ACTION_STATE, formData);

    expect(assertAllowedRolesMock).toHaveBeenCalledWith(["owner", "cashier"]);
    expect(rpc).toHaveBeenCalledWith("complete_sale", {
      p_items: [{ product_id: PRODUCT_ID, quantity_sold: 2 }],
      p_idempotency_key: IDEM_KEY,
      p_notes: "Takeaway",
    });
    expect(state.status).toBe("success");
    expect(state.receipt?.total_revenue).toBe("36000");
    expect(state.receipt).not.toHaveProperty("total_cogs");
    expect(state.receipt).not.toHaveProperty("estimated_gross_profit");
    expect(revalidatePathMock).toHaveBeenCalledWith("/sales");
    expect(revalidatePathMock).toHaveBeenCalledWith("/products");
  });

  it("handles idempotent duplicate sale replay cleanly", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(CASHIER_USER);

    createSupabaseServerClientMock.mockResolvedValueOnce({
      rpc: vi.fn(async () => ({
        data: [
          {
            sale_id: SALE_ID,
            reference_code: "SAL-20261201-ABCDEF123456",
            sold_by: "cashier-1",
            total_revenue: 36000,
            notes: null,
            sold_at: "2026-12-01T10:00:00.000Z",
            was_duplicate: true,
          },
        ],
        error: null,
      })),
    });

    const formData = new FormData();
    formData.set(
      "items_json",
      JSON.stringify([{ product_id: PRODUCT_ID, quantity_sold: 2 }])
    );
    formData.set("idempotency_key", IDEM_KEY);

    const state = await completeSaleAction(INITIAL_ACTION_STATE, formData);
    expect(state.status).toBe("success");
    expect(state.receipt?.was_duplicate).toBe(true);
    expect(state.message).toContain("already recorded");
  });

  it("denies production_staff and unauthenticated users without calling complete_sale", async () => {
    assertAllowedRolesMock.mockRejectedValueOnce(
      new AuthorizationError(
        "FORBIDDEN",
        "You do not have permission to perform this action."
      )
    );

    const formData = new FormData();
    formData.set(
      "items_json",
      JSON.stringify([{ product_id: PRODUCT_ID, quantity_sold: 1 }])
    );
    formData.set("idempotency_key", IDEM_KEY);

    const state = await completeSaleAction(INITIAL_ACTION_STATE, formData);
    expect(state.status).toBe("error");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("maps insufficient finished stock (22023) and rejects invalid server payloads", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(CASHIER_USER);
    createSupabaseServerClientMock.mockResolvedValueOnce({
      rpc: vi.fn(async () => ({
        data: null,
        error: {
          code: "22023",
          message:
            'Insufficient stock for product "Butter Croissant" (PRD-CROIS): requested 10, available 2.',
        },
      })),
    });

    const insuff = await recordSale({
      items: [{ product_id: PRODUCT_ID, quantity_sold: 10 }],
      idempotency_key: IDEM_KEY,
    });
    expect(insuff.data).toBeNull();
    expect(insuff.error?.code).toBe("INSUFFICIENT_STOCK");

    assertAllowedRolesMock.mockResolvedValueOnce(CASHIER_USER);
    const invalid = await recordSale({
      items: [],
      idempotency_key: "short",
    });
    expect(invalid.data).toBeNull();
    expect(invalid.error?.code).toBe("VALIDATION_ERROR");
  });
});
