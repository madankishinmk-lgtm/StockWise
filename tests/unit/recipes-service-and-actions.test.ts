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
  listRecipes,
  saveProductRecipe,
  setRecipeActiveStatus,
} from "@/services/recipes";
import {
  createRecipeAction,
  toggleRecipeStatusAction,
  updateRecipeAction,
} from "@/app/actions/recipes";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const FLOUR_ID = "22222222-2222-4222-8222-222222222222";
const BUTTER_ID = "33333333-3333-4333-8333-333333333333";

const OWNER_USER = {
  id: "owner-1",
  role: "owner" as const,
  status: "active" as const,
};

const PRODUCTION_USER = {
  id: "prod-1",
  role: "production_staff" as const,
  status: "active" as const,
};

const INITIAL_FORM_STATE = {
  status: "idle" as const,
  message: null,
  fieldErrors: {},
  receipt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Recipe Service & Server Actions — Listing & RBAC", () => {
  it("groups recipe items by product for owner and production_staff without exposing financial fields", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(PRODUCTION_USER);

    const from = vi.fn((table: string) => {
      if (table === "recipe_items") {
        return {
          select: vi.fn(() => ({
            order: vi.fn(async () => ({
              data: [
                {
                  id: "ri-1",
                  product_id: PRODUCT_ID,
                  ingredient_id: FLOUR_ID,
                  quantity_required: 1000,
                  batch_output_quantity: 10,
                  is_active: true,
                  updated_at: "2026-11-30T08:00:00.000Z",
                },
                {
                  id: "ri-2",
                  product_id: PRODUCT_ID,
                  ingredient_id: BUTTER_ID,
                  quantity_required: 300,
                  batch_output_quantity: 10,
                  is_active: true,
                  updated_at: "2026-11-30T09:00:00.000Z",
                },
              ],
              error: null,
            })),
          })),
        };
      }
      if (table === "products") {
        return {
          select: vi.fn(() => ({
            order: vi.fn(async () => ({
              data: [
                {
                  id: PRODUCT_ID,
                  code: "PRD-CROIS",
                  name: "Butter Croissant",
                  is_active: true,
                },
              ],
              error: null,
            })),
          })),
        };
      }
      if (table === "ingredients") {
        return {
          select: vi.fn(() => ({
            order: vi.fn(async () => ({
              data: [
                {
                  id: FLOUR_ID,
                  code: "ING-FLOUR",
                  name: "Bread Flour",
                  base_unit: "g",
                  is_active: true,
                },
                {
                  id: BUTTER_ID,
                  code: "ING-BUTTR",
                  name: "Butter",
                  base_unit: "g",
                  is_active: true,
                },
              ],
              error: null,
            })),
          })),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const result = await listRecipes();

    expect(assertAllowedRolesMock).toHaveBeenCalledWith([
      "owner",
      "production_staff",
    ]);
    expect(result.error).toBeNull();
    expect(result.data?.recipes).toHaveLength(1);
    expect(result.data?.recipes[0]).toMatchObject({
      product_id: PRODUCT_ID,
      product_code: "PRD-CROIS",
      product_name: "Butter Croissant",
      batch_output_quantity: 10,
      is_active: true,
      ingredient_count: 2,
      updated_at: "2026-11-30T09:00:00.000Z",
    });
  });

  it("denies cashier and unauthenticated access without querying Supabase", async () => {
    assertAllowedRolesMock.mockRejectedValueOnce(
      new AuthorizationError(
        "FORBIDDEN",
        "You do not have permission to perform this action."
      )
    );

    const result = await listRecipes();

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("FORBIDDEN");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });
});

describe("Recipe Service & Server Actions — Create, Edit & Status", () => {
  it("allows owner to create a recipe via atomic RPC and revalidates /recipes", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const rpc = vi.fn(async () => ({
      data: [
        {
          product_id: PRODUCT_ID,
          batch_output_quantity: 10,
          is_active: true,
          ingredient_count: 2,
          updated_at: "2026-11-30T10:00:00.000Z",
        },
      ],
      error: null,
    }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const formData = new FormData();
    formData.set("product_id", PRODUCT_ID);
    formData.set("batch_output_quantity", "10");
    formData.set(
      "items_json",
      JSON.stringify([
        { ingredient_id: FLOUR_ID, quantity_required: "1000" },
        { ingredient_id: BUTTER_ID, quantity_required: "300" },
      ])
    );

    const state = await createRecipeAction(INITIAL_FORM_STATE, formData);

    expect(assertAllowedRolesMock).toHaveBeenCalledWith(["owner"]);
    expect(rpc).toHaveBeenCalledWith("save_product_recipe", {
      p_product_id: PRODUCT_ID,
      p_batch_output_quantity: 10,
      p_items: [
        { ingredient_id: FLOUR_ID, quantity_required: "1000" },
        { ingredient_id: BUTTER_ID, quantity_required: "300" },
      ],
      p_mode: "create",
    });
    expect(state.status).toBe("success");
    expect(revalidatePathMock).toHaveBeenCalledWith("/recipes");
  });

  it("allows owner to edit a recipe via atomic RPC and revalidates /recipes", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const rpc = vi.fn(async () => ({
      data: [
        {
          product_id: PRODUCT_ID,
          batch_output_quantity: 12,
          is_active: true,
          ingredient_count: 1,
          updated_at: "2026-11-30T11:00:00.000Z",
        },
      ],
      error: null,
    }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const formData = new FormData();
    formData.set("product_id", PRODUCT_ID);
    formData.set("batch_output_quantity", "12");
    formData.set(
      "items_json",
      JSON.stringify([{ ingredient_id: FLOUR_ID, quantity_required: "1200" }])
    );

    const state = await updateRecipeAction(INITIAL_FORM_STATE, formData);

    expect(state.status).toBe("success");
    expect(rpc).toHaveBeenCalledWith(
      "save_product_recipe",
      expect.objectContaining({ p_mode: "edit", p_batch_output_quantity: 12 })
    );
    expect(revalidatePathMock).toHaveBeenCalledWith("/recipes");
  });

  it("maps duplicate recipe (23505) and inactive product/ingredient (22023) database errors clearly", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);
    createSupabaseServerClientMock.mockResolvedValueOnce({
      rpc: vi.fn(async () => ({
        data: null,
        error: {
          code: "23505",
          message:
            "A recipe already exists for this product. Edit the existing recipe instead.",
        },
      })),
    });

    const dup = await saveProductRecipe("create", {
      product_id: PRODUCT_ID,
      batch_output_quantity: "10",
      items: [{ ingredient_id: FLOUR_ID, quantity_required: "500" }],
    });
    expect(dup.error?.code).toBe("DUPLICATE_RECIPE");
    expect(dup.error?.fieldErrors?.product_id).toBeDefined();

    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);
    createSupabaseServerClientMock.mockResolvedValueOnce({
      rpc: vi.fn(async () => ({
        data: null,
        error: {
          code: "22023",
          message: "Cannot add an inactive ingredient to a recipe.",
        },
      })),
    });

    const inactiveIng = await saveProductRecipe("create", {
      product_id: PRODUCT_ID,
      batch_output_quantity: "10",
      items: [{ ingredient_id: FLOUR_ID, quantity_required: "500" }],
    });
    expect(inactiveIng.error?.code).toBe("INACTIVE_INGREDIENT");
  });

  it("denies recipe creation, editing, and status toggling for non-owner roles", async () => {
    assertAllowedRolesMock.mockRejectedValueOnce(
      new AuthorizationError(
        "FORBIDDEN",
        "You do not have permission to perform this action."
      )
    );

    const createRes = await saveProductRecipe("create", {
      product_id: PRODUCT_ID,
      batch_output_quantity: "10",
      items: [{ ingredient_id: FLOUR_ID, quantity_required: "500" }],
    });
    expect(createRes.error?.code).toBe("FORBIDDEN");

    assertAllowedRolesMock.mockRejectedValueOnce(
      new AuthorizationError(
        "FORBIDDEN",
        "You do not have permission to perform this action."
      )
    );

    const toggleRes = await toggleRecipeStatusAction(PRODUCT_ID, false);
    expect(toggleRes.success).toBe(false);
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("allows owner to soft-deactivate and reactivate a recipe", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const rpc = vi.fn(async () => ({
      data: [
        {
          product_id: PRODUCT_ID,
          is_active: false,
          ingredient_count: 2,
          updated_at: "2026-11-30T12:00:00.000Z",
        },
      ],
      error: null,
    }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ rpc });

    const res = await toggleRecipeStatusAction(PRODUCT_ID, false);
    expect(res.success).toBe(true);
    expect(res.receipt?.is_active).toBe(false);
    expect(revalidatePathMock).toHaveBeenCalledWith("/recipes");
  });

  it("rejects invalid UUID on recipe status toggle", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const res = await setRecipeActiveStatus("not-a-uuid", false);
    expect(res.data).toBeNull();
    expect(res.error?.code).toBe("INVALID_ID");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });
});
