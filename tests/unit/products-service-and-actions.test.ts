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
  createProduct,
  listProducts,
  setProductActiveStatus,
  updateProduct,
} from "@/services/products";
import {
  createProductAction,
  toggleProductStatusAction,
  updateProductAction,
} from "@/app/actions/products";

const SAMPLE_ID = "11111111-1111-4111-8111-111111111111";

const SAMPLE_ROW = {
  id: SAMPLE_ID,
  code: "PRD-CROISSANT",
  name: "Butter Croissant",
  description: "Flaky butter pastry",
  selling_price: 18000,
  min_stock_threshold: 5,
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

const CASHIER_USER = {
  id: "cashier-1",
  email: "cashier@stockwise.local.test",
  full_name: "Front Counter Cashier",
  role: "cashier" as const,
  status: "active" as const,
};

const INITIAL_FORM_STATE = {
  status: "idle" as const,
  message: null,
  fieldErrors: {},
  product: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Product Service & Server Actions — Listing & RBAC", () => {
  it("lists products joined with operational finished-stock quantities for owner, production_staff, and cashier", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(CASHIER_USER);

    const orderByName = vi.fn(async () => ({
      data: [SAMPLE_ROW],
      error: null,
    }));
    const orderByActive = vi.fn(() => ({ order: orderByName }));
    const selectProducts = vi.fn(() => ({ order: orderByActive }));

    const selectBalances = vi.fn(async () => ({
      data: [
        {
          product_id: SAMPLE_ID,
          quantity_on_hand: 24,
          updated_at: "2026-11-30T01:00:00.000Z",
        },
      ],
      error: null,
    }));

    const from = vi.fn((table: string) => {
      if (table === "products") return { select: selectProducts };
      if (table === "v_product_stock_quantities") {
        return { select: selectBalances };
      }
      throw new Error(`Unexpected table query: ${table}`);
    });

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const result = await listProducts();

    expect(assertAllowedRolesMock).toHaveBeenCalledWith([
      "owner",
      "production_staff",
      "cashier",
    ]);
    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1);
    expect(result.data?.[0]).toMatchObject({
      id: SAMPLE_ID,
      code: "PRD-CROISSANT",
      name: "Butter Croissant",
      selling_price: "18000",
      quantity_on_hand: 24,
      min_stock_threshold: 5,
      is_active: true,
    });
  });

  it("denies listing for unauthenticated or inactive users without querying Supabase", async () => {
    assertAllowedRolesMock.mockRejectedValueOnce(
      new AuthorizationError("UNAUTHENTICATED", "Authentication is required.")
    );

    const result = await listProducts();

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("UNAUTHENTICATED");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("returns a safe error message when product retrieval fails", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const orderByName = vi.fn(async () => ({
      data: null,
      error: { code: "XX000", message: "internal pg details" },
    }));
    const orderByActive = vi.fn(() => ({ order: orderByName }));
    const selectProducts = vi.fn(() => ({ order: orderByActive }));
    const selectBalances = vi.fn(async () => ({ data: [], error: null }));

    const from = vi.fn((table: string) => {
      if (table === "products") return { select: selectProducts };
      return { select: selectBalances };
    });

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const result = await listProducts();

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("DATABASE_ERROR");
    expect(result.error?.message).not.toContain("internal pg details");
  });
});

describe("Product Service & Server Actions — Create", () => {
  it("allows owner to create a product and revalidates /products", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const single = vi.fn(async () => ({ data: SAMPLE_ROW, error: null }));
    const select = vi.fn(() => ({ single }));
    const insert = vi.fn(() => ({ select }));
    const from = vi.fn(() => ({ insert }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const formData = new FormData();
    formData.set("code", "prd-croissant");
    formData.set("name", "Butter Croissant");
    formData.set("description", "Flaky butter pastry");
    formData.set("selling_price", "18000");
    formData.set("min_stock_threshold", "5");

    const state = await createProductAction(INITIAL_FORM_STATE, formData);

    expect(assertAllowedRolesMock).toHaveBeenCalledWith(["owner"]);
    expect(state.status).toBe("success");
    expect(state.product?.code).toBe("PRD-CROISSANT");
    expect(revalidatePathMock).toHaveBeenCalledWith("/products");
  });

  it("denies product creation for non-owner roles (production_staff / cashier)", async () => {
    assertAllowedRolesMock.mockRejectedValueOnce(
      new AuthorizationError(
        "FORBIDDEN",
        "You do not have permission to perform this action."
      )
    );

    const formData = new FormData();
    formData.set("code", "PRD-DONUT");
    formData.set("name", "Glazed Donut");
    formData.set("selling_price", "12000");

    const state = await createProductAction(INITIAL_FORM_STATE, formData);

    expect(state.status).toBe("error");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("rejects invalid product inputs server-side without querying Supabase", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const result = await createProduct({
      code: "!",
      name: "  ",
      selling_price: "0",
      min_stock_threshold: "-3",
    });

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("VALIDATION_ERROR");
    expect(result.error?.fieldErrors?.code).toBeDefined();
    expect(result.error?.fieldErrors?.name).toBeDefined();
    expect(result.error?.fieldErrors?.selling_price).toBeDefined();
    expect(result.error?.fieldErrors?.min_stock_threshold).toBeDefined();
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("maps duplicate product code (23505) to DUPLICATE_CODE with field error", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const single = vi.fn(async () => ({
      data: null,
      error: {
        code: "23505",
        message: 'duplicate key value violates unique constraint "uq_products_code"',
      },
    }));
    const select = vi.fn(() => ({ single }));
    const insert = vi.fn(() => ({ select }));
    const from = vi.fn(() => ({ insert }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const result = await createProduct({
      code: "PRD-CROISSANT",
      name: "Duplicate Croissant",
      selling_price: "18000",
    });

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("DUPLICATE_CODE");
    expect(result.error?.fieldErrors?.code).toContain("already in use");
  });
});

describe("Product Service & Server Actions — Update", () => {
  it("allows owner to update a product and revalidates /products", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const updatedRow = { ...SAMPLE_ROW, selling_price: 20000 };
    const maybeSingle = vi.fn(async () => ({ data: updatedRow, error: null }));
    const select = vi.fn(() => ({ maybeSingle }));
    const eq = vi.fn(() => ({ select }));
    const update = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ update }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const formData = new FormData();
    formData.set("id", SAMPLE_ID);
    formData.set("code", "PRD-CROISSANT");
    formData.set("name", "Butter Croissant");
    formData.set("selling_price", "20000");
    formData.set("min_stock_threshold", "5");

    const state = await updateProductAction(INITIAL_FORM_STATE, formData);

    expect(state.status).toBe("success");
    expect(state.product?.selling_price).toBe("20000");
    expect(revalidatePathMock).toHaveBeenCalledWith("/products");
  });

  it("rejects updates with an invalid UUID", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const result = await updateProduct("bad-id", {
      code: "PRD-CROISSANT",
      name: "Butter Croissant",
      selling_price: "18000",
    });

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("INVALID_ID");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });
});

describe("Product Service & Server Actions — Soft Deactivation & Reactivation", () => {
  it("allows owner to soft-deactivate a product and revalidates /products", async () => {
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

    const result = await toggleProductStatusAction(SAMPLE_ID, false);

    expect(result.success).toBe(true);
    expect(result.product?.is_active).toBe(false);
    expect(update).toHaveBeenCalledWith({ is_active: false });
    expect(revalidatePathMock).toHaveBeenCalledWith("/products");
  });

  it("denies product status changes for non-owner roles", async () => {
    assertAllowedRolesMock.mockRejectedValueOnce(
      new AuthorizationError(
        "FORBIDDEN",
        "You do not have permission to perform this action."
      )
    );

    const result = await toggleProductStatusAction(SAMPLE_ID, false);

    expect(result.success).toBe(false);
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("returns NOT_FOUND when toggling a missing product", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce(OWNER_USER);

    const maybeSingle = vi.fn(async () => ({ data: null, error: null }));
    const select = vi.fn(() => ({ maybeSingle }));
    const eq = vi.fn(() => ({ select }));
    const update = vi.fn(() => ({ eq }));
    const from = vi.fn(() => ({ update }));

    createSupabaseServerClientMock.mockResolvedValueOnce({ from });

    const result = await setProductActiveStatus(SAMPLE_ID, false);

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("NOT_FOUND");
  });
});
