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
  getProductionBatchDetail,
  listProducibleProducts,
  listProductionHistory,
  recordProductionBatch,
} from "@/services/production";
import { recordProductionBatchAction } from "@/app/actions/production";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const INACTIVE_RECIPE_PRODUCT_ID = "11111111-1111-4111-8111-111111111112";
const FLOUR_ID = "22222222-2222-4222-8222-222222222222";
const BATCH_ID = "33333333-3333-4333-8333-333333333333";
const IDEM_KEY = "prod-44444444-4444-4444-8444-444444444444";

const PRODUCTION_STAFF_USER = {
  id: "prod-1",
  role: "production_staff" as const,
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

describe("Production Service — Operational Retrieval & Financial Isolation", () => {
  it("lists only active products with active recipes and active ingredients, exposing zero financial fields", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(PRODUCTION_STAFF_USER);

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
                    is_active: true,
                  },
                  {
                    id: INACTIVE_RECIPE_PRODUCT_ID,
                    code: "PRD-OLD",
                    name: "Paused Tart",
                    is_active: true,
                  },
                ],
                error: null,
              })),
            })),
          })),
        };
      }
      if (table === "recipe_items") {
        return {
          select: vi.fn(async () => ({
            data: [
              {
                product_id: PRODUCT_ID,
                ingredient_id: FLOUR_ID,
                quantity_required: 1000,
                batch_output_quantity: 10,
                is_active: true,
              },
              {
                product_id: INACTIVE_RECIPE_PRODUCT_ID,
                ingredient_id: FLOUR_ID,
                quantity_required: 500,
                batch_output_quantity: 5,
                is_active: false,
              },
            ],
            error: null,
          })),
        };
      }
      if (table === "ingredients") {
        return {
          select: vi.fn(async () => ({
            data: [
              {
                id: FLOUR_ID,
                code: "ING-FLOUR",
                name: "Bread Flour",
                base_unit: "g",
                is_active: true,
              },
            ],
            error: null,
          })),
        };
      }
      if (table === "v_ingredient_stock_quantities") {
        return {
          select: vi.fn(async () => ({
            data: [{ ingredient_id: FLOUR_ID, quantity_on_hand: 5000 }],
            error: null,
          })),
        };
      }
      if (table === "v_product_stock_quantities") {
        return {
          select: vi.fn(async () => ({
            data: [{ product_id: PRODUCT_ID, quantity_on_hand: 12 }],
            error: null,
          })),
        };
      }
      throw new Error(`Unexpected table queried: ${table}`);
    });

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const result = await listProducibleProducts();

    expect(assertAllowedRolesMock).toHaveBeenCalledWith([
      "owner",
      "production_staff",
    ]);
    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1);
    expect(result.data?.[0]).toMatchObject({
      product_id: PRODUCT_ID,
      product_code: "PRD-CROIS",
      batch_output_quantity: 10,
      current_product_stock: 12,
    });
    expect(result.data?.[0].ingredients[0]).not.toHaveProperty("total_value");
    expect(result.data?.[0].ingredients[0]).not.toHaveProperty(
      "weighted_avg_unit_cost"
    );
    expect(queriedTables).not.toContain("ingredient_stock_balances");
    expect(queriedTables).not.toContain("product_stock_balances");
  });

  it("retrieves operational production history and batch details without exposing financial snapshots", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(PRODUCTION_STAFF_USER);

    const from = vi.fn((table: string) => {
      if (table === "v_production_batches_operational") {
        return {
          select: vi.fn(() => ({
            order: vi.fn(() => ({
              order: vi.fn(() => ({
                range: vi.fn(async () => ({
                  data: [
                    {
                      id: BATCH_ID,
                      reference_code: "PRD-20261201-ABCDEF123456",
                      product_id: PRODUCT_ID,
                      quantity_produced: 20,
                      produced_by: "prod-1",
                      notes: "Morning bake",
                      produced_at: "2026-12-01T08:00:00.000Z",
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
      if (table === "products") {
        return {
          select: vi.fn(() => ({
            in: vi.fn(async () => ({
              data: [
                {
                  id: PRODUCT_ID,
                  code: "PRD-CROIS",
                  name: "Butter Croissant",
                },
              ],
              error: null,
            })),
          })),
        };
      }
      if (table === "v_production_consumptions_operational") {
        return {
          select: vi.fn(() => ({
            in: vi.fn(async () => ({
              data: [
                {
                  id: "pc-1",
                  production_batch_id: BATCH_ID,
                  ingredient_id: FLOUR_ID,
                  consumed_quantity: 2000,
                },
              ],
              error: null,
            })),
          })),
        };
      }
      if (table === "ingredients") {
        return {
          select: vi.fn(async () => ({
            data: [
              {
                id: FLOUR_ID,
                code: "ING-FLOUR",
                name: "Bread Flour",
                base_unit: "g",
              },
            ],
            error: null,
          })),
        };
      }
      if (table === "profiles") {
        return {
          select: vi.fn(() => ({
            in: vi.fn(async () => ({
              data: [{ id: "prod-1", full_name: "Head Baker" }],
              error: null,
            })),
          })),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const res = await listProductionHistory({ page: "1" });
    expect(res.error).toBeNull();
    expect(res.data?.batches).toHaveLength(1);
    const batch = res.data?.batches[0];
    expect(batch).toMatchObject({
      reference_code: "PRD-20261201-ABCDEF123456",
      quantity_produced: 20,
      produced_by_name: "Head Baker",
    });
    expect(batch).not.toHaveProperty("total_ingredient_cost");
    expect(batch).not.toHaveProperty("unit_cost_snapshot");
    expect(batch?.consumptions[0]).not.toHaveProperty("total_cost");
    expect(batch?.consumptions[0]).not.toHaveProperty("unit_cost_snapshot");
  });

  it("rejects invalid batch ID on getProductionBatchDetail before querying Supabase", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(PRODUCTION_STAFF_USER);

    const res = await getProductionBatchDetail("bad-id");
    expect(res.data).toBeNull();
    expect(res.error?.code).toBe("INVALID_ID");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });
});

describe("Production Service & Server Action — confirm_production RPC", () => {
  it("records production via confirm_production and revalidates all affected routes", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(PRODUCTION_STAFF_USER);

    const rpc = vi.fn(async () => ({
      data: [
        {
          batch_id: BATCH_ID,
          reference_code: "PRD-20261201-ABCDEF123456",
          product_id: PRODUCT_ID,
          quantity_produced: 20,
          produced_by: "prod-1",
          notes: "Morning bake",
          produced_at: "2026-12-01T08:00:00.000Z",
          was_duplicate: false,
        },
      ],
      error: null,
    }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const formData = new FormData();
    formData.set("product_id", PRODUCT_ID);
    formData.set("batch_count", "2");
    formData.set("idempotency_key", IDEM_KEY);
    formData.set("notes", "Morning bake");

    const state = await recordProductionBatchAction(
      INITIAL_ACTION_STATE,
      formData
    );

    expect(assertAllowedRolesMock).toHaveBeenCalledWith([
      "owner",
      "production_staff",
    ]);
    expect(rpc).toHaveBeenCalledWith("confirm_production", {
      p_product_id: PRODUCT_ID,
      p_batch_count: 2,
      p_idempotency_key: IDEM_KEY,
      p_notes: "Morning bake",
    });
    expect(state.status).toBe("success");
    expect(state.receipt?.reference_code).toBe("PRD-20261201-ABCDEF123456");
    expect(state.receipt).not.toHaveProperty("total_ingredient_cost");
    expect(state.receipt).not.toHaveProperty("unit_cost_snapshot");

    expect(revalidatePathMock).toHaveBeenCalledWith("/production");
    expect(revalidatePathMock).toHaveBeenCalledWith("/ingredients");
    expect(revalidatePathMock).toHaveBeenCalledWith("/ingredients/movements");
    expect(revalidatePathMock).toHaveBeenCalledWith("/products");
  });

  it("handles idempotent duplicate replay cleanly", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(PRODUCTION_STAFF_USER);

    const rpc = vi.fn(async () => ({
      data: [
        {
          batch_id: BATCH_ID,
          reference_code: "PRD-20261201-ABCDEF123456",
          product_id: PRODUCT_ID,
          quantity_produced: 20,
          produced_by: "prod-1",
          notes: null,
          produced_at: "2026-12-01T08:00:00.000Z",
          was_duplicate: true,
        },
      ],
      error: null,
    }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const formData = new FormData();
    formData.set("product_id", PRODUCT_ID);
    formData.set("batch_count", "2");
    formData.set("idempotency_key", IDEM_KEY);

    const state = await recordProductionBatchAction(
      INITIAL_ACTION_STATE,
      formData
    );

    expect(state.status).toBe("success");
    expect(state.receipt?.was_duplicate).toBe(true);
    expect(state.message).toContain("already recorded");
  });

  it("maps insufficient stock (22023) and unauthorized role (FORBIDDEN) errors safely", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(PRODUCTION_STAFF_USER);
    createSupabaseServerClientMock.mockResolvedValueOnce({
      rpc: vi.fn(async () => ({
        data: null,
        error: {
          code: "22023",
          message:
            'Insufficient stock for ingredient "Bread Flour" (ING-FLOUR): required 4000, available 1000.',
        },
      })),
    });

    const insuff = await recordProductionBatch({
      product_id: PRODUCT_ID,
      batch_count: "4",
      idempotency_key: IDEM_KEY,
    });
    expect(insuff.data).toBeNull();
    expect(insuff.error?.code).toBe("INSUFFICIENT_STOCK");
    expect(insuff.error?.fieldErrors?.batch_count).toBeDefined();

    // Cashier denied
    assertAllowedRolesMock.mockRejectedValueOnce(
      new AuthorizationError(
        "FORBIDDEN",
        "You do not have permission to perform this action."
      )
    );

    const formData = new FormData();
    formData.set("product_id", PRODUCT_ID);
    formData.set("batch_count", "1");
    formData.set("idempotency_key", IDEM_KEY);

    const denied = await recordProductionBatchAction(
      INITIAL_ACTION_STATE,
      formData
    );
    expect(denied.status).toBe("error");
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("rejects invalid server-side inputs without calling confirm_production", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(PRODUCTION_STAFF_USER);

    const res = await recordProductionBatch({
      product_id: "invalid",
      batch_count: "0",
      idempotency_key: "short",
    });

    expect(res.data).toBeNull();
    expect(res.error?.code).toBe("VALIDATION_ERROR");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });
});
