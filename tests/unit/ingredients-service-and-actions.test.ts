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
  createIngredient,
  listIngredients,
  setIngredientActiveStatus,
  updateIngredient,
} from "@/services/ingredients";
import {
  createIngredientAction,
  toggleIngredientStatusAction,
  updateIngredientAction,
} from "@/app/actions/ingredients";

const SAMPLE_ID = "11111111-1111-4111-8111-111111111111";

const SAMPLE_ROW = {
  id: SAMPLE_ID,
  code: "ING-FLOUR",
  name: "Bread Flour",
  base_unit: "g" as const,
  min_stock_threshold: 5000,
  is_active: true,
  created_at: "2026-11-30T00:00:00.000Z",
  updated_at: "2026-11-30T00:00:00.000Z",
};

const OWNER_USER = {
  id: "owner-1",
  email: "owner@stockwise.local.test",
  full_name: "Bakery Owner",
  role: "owner" as const,
  status: "active" as const,
};

const PRODUCTION_USER = {
  id: "prod-1",
  email: "production@stockwise.local.test",
  full_name: "Head Baker",
  role: "production_staff" as const,
  status: "active" as const,
};

const INITIAL_FORM_STATE = {
  status: "idle" as const,
  message: null,
  fieldErrors: {},
  ingredient: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Ingredient Service & Server Actions — Listing & RBAC", () => {
  it("lists ingredients joined with operational stock quantities for owner and production_staff", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(PRODUCTION_USER);

    const orderByName = vi.fn(async () => ({
      data: [SAMPLE_ROW],
      error: null,
    }));
    const orderByActive = vi.fn(() => ({ order: orderByName }));
    const selectIngredients = vi.fn(() => ({ order: orderByActive }));

    const selectBalances = vi.fn(async () => ({
      data: [
        {
          ingredient_id: SAMPLE_ID,
          quantity_on_hand: 12500.5,
          updated_at: "2026-11-30T01:00:00.000Z",
        },
      ],
      error: null,
    }));

    const from = vi.fn((table: string) => {
      if (table === "ingredients") return { select: selectIngredients };
      if (table === "v_ingredient_stock_quantities") {
        return { select: selectBalances };
      }
      throw new Error(`Unexpected table query: ${table}`);
    });

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const result = await listIngredients();

    expect(assertAllowedRolesMock).toHaveBeenCalledWith([
      "owner",
      "production_staff",
    ]);
    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1);
    expect(result.data?.[0]).toMatchObject({
      id: SAMPLE_ID,
      code: "ING-FLOUR",
      name: "Bread Flour",
      base_unit: "g",
      min_stock_threshold: "5000",
      quantity_on_hand: "12500.5",
      is_active: true,
    });
  });

  it("denies listing for cashier or unauthenticated users without querying Supabase", async () => {
    assertAllowedRolesMock.mockRejectedValueOnce(
      new AuthorizationError(
        "FORBIDDEN",
        "You do not have permission to perform this action."
      )
    );

    const result = await listIngredients();

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("FORBIDDEN");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("returns a safe error message when ingredient retrieval fails in PostgreSQL", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const orderByName = vi.fn(async () => ({
      data: null,
      error: { code: "XX000", message: "internal database failure" },
    }));
    const orderByActive = vi.fn(() => ({ order: orderByName }));
    const selectIngredients = vi.fn(() => ({ order: orderByActive }));
    const selectBalances = vi.fn(async () => ({ data: [], error: null }));

    const from = vi.fn((table: string) => {
      if (table === "ingredients") return { select: selectIngredients };
      return { select: selectBalances };
    });

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const result = await listIngredients();

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("DATABASE_ERROR");
    expect(result.error?.message).not.toContain("internal database failure");
  });
});

describe("Ingredient Service & Server Actions — Create", () => {
  it("allows owner to create an ingredient and revalidates /ingredients", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const single = vi.fn(async () => ({ data: SAMPLE_ROW, error: null }));
    const select = vi.fn(() => ({ single }));
    const insert = vi.fn(() => ({ select }));
    const from = vi.fn(() => ({ insert }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const formData = new FormData();
    formData.set("code", "ing-flour");
    formData.set("name", "Bread Flour");
    formData.set("base_unit", "g");
    formData.set("min_stock_threshold", "5000");

    const state = await createIngredientAction(INITIAL_FORM_STATE, formData);

    expect(assertAllowedRolesMock).toHaveBeenCalledWith(["owner"]);
    expect(state.status).toBe("success");
    expect(state.ingredient?.code).toBe("ING-FLOUR");
    expect(revalidatePathMock).toHaveBeenCalledWith("/ingredients");
  });

  it("rejects creation for production_staff (read-only role)", async () => {
    assertAllowedRolesMock.mockRejectedValueOnce(
      new AuthorizationError(
        "FORBIDDEN",
        "You do not have permission to perform this action."
      )
    );

    const formData = new FormData();
    formData.set("code", "ING-SUGAR");
    formData.set("name", "Granulated Sugar");
    formData.set("base_unit", "g");
    formData.set("min_stock_threshold", "1000");

    const state = await createIngredientAction(INITIAL_FORM_STATE, formData);

    expect(state.status).toBe("error");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("rejects invalid server-side input before querying Supabase", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const result = await createIngredient({
      code: "!",
      name: "   ",
      base_unit: "kg",
      min_stock_threshold: "-5",
    });

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("VALIDATION_ERROR");
    expect(result.error?.fieldErrors?.code).toBeDefined();
    expect(result.error?.fieldErrors?.name).toBeDefined();
    expect(result.error?.fieldErrors?.base_unit).toBeDefined();
    expect(result.error?.fieldErrors?.min_stock_threshold).toBeDefined();
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("maps duplicate ingredient code (23505) to a clear field error", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const single = vi.fn(async () => ({
      data: null,
      error: {
        code: "23505",
        message: 'duplicate key value violates unique constraint "uq_ingredients_code"',
      },
    }));
    const select = vi.fn(() => ({ single }));
    const insert = vi.fn(() => ({ select }));
    const from = vi.fn(() => ({ insert }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const result = await createIngredient({
      code: "ING-FLOUR",
      name: "Duplicate Flour",
      base_unit: "g",
      min_stock_threshold: "1000",
    });

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("DUPLICATE_CODE");
    expect(result.error?.fieldErrors?.code).toContain("already in use");
  });
});

describe("Ingredient Service & Server Actions — Update", () => {
  it("allows owner to update an ingredient and revalidates /ingredients", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const updatedRow = { ...SAMPLE_ROW, name: "Organic Bread Flour" };
    const maybeSingle = vi.fn(async () => ({ data: updatedRow, error: null }));
    const select = vi.fn(() => ({ maybeSingle }));
    const eq = vi.fn(() => ({ select }));
    const update = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ update }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const formData = new FormData();
    formData.set("id", SAMPLE_ID);
    formData.set("code", "ING-FLOUR");
    formData.set("name", "Organic Bread Flour");
    formData.set("base_unit", "g");
    formData.set("min_stock_threshold", "5000");

    const state = await updateIngredientAction(INITIAL_FORM_STATE, formData);

    expect(state.status).toBe("success");
    expect(state.ingredient?.name).toBe("Organic Bread Flour");
    expect(revalidatePathMock).toHaveBeenCalledWith("/ingredients");
  });

  it("maps PostgreSQL base_unit guard error (23000) to BASE_UNIT_LOCKED", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const maybeSingle = vi.fn(async () => ({
      data: null,
      error: {
        code: "23000",
        message: "Cannot change base_unit once dependent inventory or recipe records exist.",
      },
    }));
    const select = vi.fn(() => ({ maybeSingle }));
    const eq = vi.fn(() => ({ select }));
    const update = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ update }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const result = await updateIngredient(SAMPLE_ID, {
      code: "ING-FLOUR",
      name: "Bread Flour",
      base_unit: "ml",
      min_stock_threshold: "5000",
    });

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("BASE_UNIT_LOCKED");
    expect(result.error?.fieldErrors?.base_unit).toBeDefined();
  });

  it("rejects updates with an invalid UUID", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const result = await updateIngredient("bad-id", {
      code: "ING-FLOUR",
      name: "Bread Flour",
      base_unit: "g",
      min_stock_threshold: "5000",
    });

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("INVALID_ID");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });
});

describe("Ingredient Service & Server Actions — Soft Deactivation & Reactivation", () => {
  it("allows owner to soft-deactivate and reactivate an ingredient without hard delete", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const deactivatedRow = { ...SAMPLE_ROW, is_active: false };
    const maybeSingle = vi.fn(async () => ({
      data: deactivatedRow,
      error: null,
    }));
    const select = vi.fn(() => ({ maybeSingle }));
    const eq = vi.fn(() => ({ select }));
    const update = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ update }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const result = await toggleIngredientStatusAction(SAMPLE_ID, false);

    expect(result.success).toBe(true);
    expect(result.ingredient?.is_active).toBe(false);
    expect(update).toHaveBeenCalledWith({ is_active: false });
    expect(revalidatePathMock).toHaveBeenCalledWith("/ingredients");
  });

  it("denies status changes for non-owner roles", async () => {
    assertAllowedRolesMock.mockRejectedValueOnce(
      new AuthorizationError(
        "FORBIDDEN",
        "You do not have permission to perform this action."
      )
    );

    const result = await toggleIngredientStatusAction(SAMPLE_ID, false);

    expect(result.success).toBe(false);
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("returns NOT_FOUND when deactivating a missing ingredient", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const maybeSingle = vi.fn(async () => ({ data: null, error: null }));
    const select = vi.fn(() => ({ maybeSingle }));
    const eq = vi.fn(() => ({ select }));
    const update = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ update }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const result = await setIngredientActiveStatus(SAMPLE_ID, false);

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("NOT_FOUND");
  });
});
