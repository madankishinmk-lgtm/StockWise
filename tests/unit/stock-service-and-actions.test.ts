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
  recordIngredientStockAdjustment,
  recordIngredientStockIntake,
} from "@/services/stock";
import {
  recordStockAdjustmentAction,
  recordStockIntakeAction,
} from "@/app/actions/stock";

const SAMPLE_INGREDIENT_ID = "11111111-1111-4111-8111-111111111111";
const SAMPLE_IDEMPOTENCY_KEY = "22222222-2222-4222-8222-222222222222";
const SAMPLE_MOVEMENT_ID = "33333333-3333-4333-8333-333333333333";

const OWNER_USER = {
  id: "owner-1",
  email: "owner@stockwise.local.test",
  full_name: "Bakery Owner",
  role: "owner" as const,
  status: "active" as const,
};

const INITIAL_INTAKE_STATE = {
  status: "idle" as const,
  message: null,
  fieldErrors: {},
  receipt: null,
};

const INITIAL_ADJUSTMENT_STATE = {
  status: "idle" as const,
  message: null,
  fieldErrors: {},
  receipt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Stock Intake Service & Server Action", () => {
  it("allows owner to record stock intake via atomic RPC and revalidates /ingredients", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const rpc = vi.fn(async () => ({
      data: [
        {
          movement_id: SAMPLE_MOVEMENT_ID,
          ingredient_id: SAMPLE_INGREDIENT_ID,
          movement_type: "stock_in",
          quantity_change: 5000,
          unit_cost_snapshot: 15,
          value_change: 75000,
          quantity_before: 1000,
          quantity_after: 6000,
          value_before: 12000,
          value_after: 87000,
          weighted_avg_unit_cost: 14.5,
          notes: "Supplier: Bogasari | Inv #1",
          moved_at: "2026-11-30T08:00:00.000Z",
          was_duplicate: false,
        },
      ],
      error: null,
    }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const formData = new FormData();
    formData.set("ingredient_id", SAMPLE_INGREDIENT_ID);
    formData.set("quantity", "5000");
    formData.set("unit_cost", "15");
    formData.set("supplier_name", "Bogasari");
    formData.set("notes", "Inv #1");
    formData.set("idempotency_key", SAMPLE_IDEMPOTENCY_KEY);

    const state = await recordStockIntakeAction(INITIAL_INTAKE_STATE, formData);

    expect(assertAllowedRolesMock).toHaveBeenCalledWith(["owner"]);
    expect(rpc).toHaveBeenCalledWith("record_ingredient_stock_intake", {
      p_ingredient_id: SAMPLE_INGREDIENT_ID,
      p_quantity: 5000,
      p_unit_cost: 15,
      p_idempotency_key: SAMPLE_IDEMPOTENCY_KEY,
      p_supplier_name: "Bogasari",
      p_notes: "Inv #1",
    });
    expect(state.status).toBe("success");
    expect(state.receipt?.quantity_after).toBe("6000");
    expect(state.receipt?.weighted_avg_unit_cost).toBe("14.5");
    expect(revalidatePathMock).toHaveBeenCalledWith("/ingredients");
  });

  it("handles idempotent duplicate intake replay cleanly without double-counting", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const rpc = vi.fn(async () => ({
      data: [
        {
          movement_id: SAMPLE_MOVEMENT_ID,
          ingredient_id: SAMPLE_INGREDIENT_ID,
          movement_type: "stock_in",
          quantity_change: 5000,
          unit_cost_snapshot: 15,
          value_change: 75000,
          quantity_before: 1000,
          quantity_after: 6000,
          value_before: 12000,
          value_after: 87000,
          weighted_avg_unit_cost: 14.5,
          notes: null,
          moved_at: "2026-11-30T08:00:00.000Z",
          was_duplicate: true,
        },
      ],
      error: null,
    }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const formData = new FormData();
    formData.set("ingredient_id", SAMPLE_INGREDIENT_ID);
    formData.set("quantity", "5000");
    formData.set("unit_cost", "15");
    formData.set("idempotency_key", SAMPLE_IDEMPOTENCY_KEY);

    const state = await recordStockIntakeAction(INITIAL_INTAKE_STATE, formData);

    expect(state.status).toBe("success");
    expect(state.receipt?.was_duplicate).toBe(true);
    expect(state.message).toContain("already recorded");
  });

  it("denies stock intake for non-owner roles (production_staff / cashier / unauthenticated)", async () => {
    assertAllowedRolesMock.mockRejectedValueOnce(
      new AuthorizationError(
        "FORBIDDEN",
        "You do not have permission to perform this action."
      )
    );

    const formData = new FormData();
    formData.set("ingredient_id", SAMPLE_INGREDIENT_ID);
    formData.set("quantity", "500");
    formData.set("unit_cost", "10");
    formData.set("idempotency_key", SAMPLE_IDEMPOTENCY_KEY);

    const state = await recordStockIntakeAction(INITIAL_INTAKE_STATE, formData);

    expect(state.status).toBe("error");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("rejects invalid intake payloads server-side without calling RPC", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const result = await recordIngredientStockIntake({
      ingredient_id: SAMPLE_INGREDIENT_ID,
      quantity: "-10",
      unit_cost: "Infinity",
      idempotency_key: SAMPLE_IDEMPOTENCY_KEY,
    });

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("VALIDATION_ERROR");
    expect(result.error?.fieldErrors?.quantity).toBeDefined();
    expect(result.error?.fieldErrors?.unit_cost).toBeDefined();
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });
});

describe("Stock Adjustment Service & Server Action", () => {
  it("allows owner to record stock adjustment via atomic RPC and revalidates /ingredients", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const rpc = vi.fn(async () => ({
      data: [
        {
          movement_id: SAMPLE_MOVEMENT_ID,
          ingredient_id: SAMPLE_INGREDIENT_ID,
          movement_type: "adjustment_out",
          quantity_change: -250,
          unit_cost_snapshot: 14.5,
          value_change: -3625,
          quantity_before: 6000,
          quantity_after: 5750,
          value_before: 87000,
          value_after: 83375,
          weighted_avg_unit_cost: 14.5,
          notes: "Reason: Spoilage",
          moved_at: "2026-11-30T08:15:00.000Z",
          was_duplicate: false,
        },
      ],
      error: null,
    }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const formData = new FormData();
    formData.set("ingredient_id", SAMPLE_INGREDIENT_ID);
    formData.set("direction", "decrease");
    formData.set("quantity", "250");
    formData.set("reason", "Spoilage");
    formData.set("idempotency_key", SAMPLE_IDEMPOTENCY_KEY);

    const state = await recordStockAdjustmentAction(
      INITIAL_ADJUSTMENT_STATE,
      formData
    );

    expect(assertAllowedRolesMock).toHaveBeenCalledWith(["owner"]);
    expect(rpc).toHaveBeenCalledWith("record_ingredient_stock_adjustment", {
      p_ingredient_id: SAMPLE_INGREDIENT_ID,
      p_direction: "decrease",
      p_quantity: 250,
      p_reason: "Spoilage",
      p_idempotency_key: SAMPLE_IDEMPOTENCY_KEY,
      p_notes: null,
    });
    expect(state.status).toBe("success");
    expect(state.receipt?.movement_type).toBe("adjustment_out");
    expect(state.receipt?.quantity_after).toBe("5750");
    expect(revalidatePathMock).toHaveBeenCalledWith("/ingredients");
  });

  it("maps insufficient stock database error (22023) to INSUFFICIENT_STOCK with quantity field error", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const rpc = vi.fn(async () => ({
      data: null,
      error: {
        code: "22023",
        message:
          "Insufficient stock: cannot decrease by 9000 when only 5750 is on hand.",
      },
    }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const result = await recordIngredientStockAdjustment({
      ingredient_id: SAMPLE_INGREDIENT_ID,
      direction: "decrease",
      quantity: "9000",
      reason: "Write-off",
      idempotency_key: SAMPLE_IDEMPOTENCY_KEY,
    });

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("INSUFFICIENT_STOCK");
    expect(result.error?.fieldErrors?.quantity).toBeDefined();
  });

  it("maps inactive ingredient error (22023) and duplicate idempotency conflict (23505)", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const rpcInactive = vi.fn(async () => ({
      data: null,
      error: {
        code: "22023",
        message: "Cannot adjust stock for an inactive ingredient.",
      },
    }));
    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc: rpcInactive });

    const inactiveRes = await recordIngredientStockAdjustment({
      ingredient_id: SAMPLE_INGREDIENT_ID,
      direction: "increase",
      quantity: "100",
      reason: "Count",
      idempotency_key: SAMPLE_IDEMPOTENCY_KEY,
    });
    expect(inactiveRes.error?.code).toBe("INACTIVE_INGREDIENT");

    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);
    const rpcConflict = vi.fn(async () => ({
      data: null,
      error: {
        code: "23505",
        message: "Duplicate idempotency key already used for a different ingredient.",
      },
    }));
    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc: rpcConflict });

    const conflictRes = await recordIngredientStockAdjustment({
      ingredient_id: SAMPLE_INGREDIENT_ID,
      direction: "increase",
      quantity: "100",
      reason: "Count",
      idempotency_key: SAMPLE_IDEMPOTENCY_KEY,
    });
    expect(conflictRes.error?.code).toBe("DUPLICATE_SUBMISSION");
  });

  it("denies stock adjustment for non-owner roles", async () => {
    assertAllowedRolesMock.mockRejectedValueOnce(
      new AuthorizationError(
        "FORBIDDEN",
        "You do not have permission to perform this action."
      )
    );

    const result = await recordIngredientStockAdjustment({
      ingredient_id: SAMPLE_INGREDIENT_ID,
      direction: "increase",
      quantity: "100",
      reason: "Count",
      idempotency_key: SAMPLE_IDEMPOTENCY_KEY,
    });

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("FORBIDDEN");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });
});
