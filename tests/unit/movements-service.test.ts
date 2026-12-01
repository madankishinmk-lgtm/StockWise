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
import { listIngredientMovements } from "@/services/movements";

const FLOUR_ID = "11111111-1111-4111-8111-111111111111";
const SUGAR_ID = "22222222-2222-4222-8222-222222222222";

const SAMPLE_INGREDIENTS = [
  {
    id: FLOUR_ID,
    code: "ING-FLOUR",
    name: "Bread Flour",
    base_unit: "g" as const,
    is_active: true,
  },
  {
    id: SUGAR_ID,
    code: "ING-SUGAR",
    name: "Granulated Sugar",
    base_unit: "g" as const,
    is_active: true,
  },
];

const SAMPLE_MOVEMENTS = [
  {
    id: "m-2",
    ingredient_id: FLOUR_ID,
    movement_type: "adjustment_out" as const,
    quantity_change: -250,
    quantity_before: 5000,
    quantity_after: 4750,
    reference_type: "manual_adjustment",
    reference_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    performed_by: "owner-1",
    notes: "Reason: Spoilage | Damaged sack",
    moved_at: "2026-11-30T09:00:00.000Z",
  },
  {
    id: "m-1",
    ingredient_id: FLOUR_ID,
    movement_type: "stock_in" as const,
    quantity_change: 5000,
    quantity_before: 0,
    quantity_after: 5000,
    reference_type: "stock_intake",
    reference_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    performed_by: "owner-1",
    notes: "Supplier: Bogasari | Inv #1",
    moved_at: "2026-11-30T08:00:00.000Z",
  },
];

function buildMovementSupabaseMock(options: {
  ingredients?: typeof SAMPLE_INGREDIENTS;
  ingredientsError?: unknown;
  movements?: typeof SAMPLE_MOVEMENTS;
  movementsError?: unknown;
  count?: number;
}) {
  const orderCalls: Array<[string, { ascending: boolean }]> = [];
  const eqCalls: Array<[string, unknown]> = [];
  const inCalls: Array<[string, unknown[]]> = [];
  const gteCalls: Array<[string, unknown]> = [];
  const lteCalls: Array<[string, unknown]> = [];
  const rangeCalls: Array<[number, number]> = [];
  const queriedTables: string[] = [];

  const movementQuery = {
    eq(col: string, val: unknown) {
      eqCalls.push([col, val]);
      return movementQuery;
    },
    in(col: string, vals: unknown[]) {
      inCalls.push([col, vals]);
      return movementQuery;
    },
    gte(col: string, val: unknown) {
      gteCalls.push([col, val]);
      return movementQuery;
    },
    lte(col: string, val: unknown) {
      lteCalls.push([col, val]);
      return movementQuery;
    },
    order(col: string, opts: { ascending: boolean }) {
      orderCalls.push([col, opts]);
      return movementQuery;
    },
    async range(start: number, end: number) {
      rangeCalls.push([start, end]);
      return {
        data: options.movements ?? SAMPLE_MOVEMENTS,
        error: options.movementsError ?? null,
        count: options.count ?? (options.movements ?? SAMPLE_MOVEMENTS).length,
      };
    },
  };

  const from = vi.fn((table: string) => {
    queriedTables.push(table);
    if (table === "ingredients") {
      return {
        select: vi.fn(() => ({
          order: vi.fn(async () => ({
            data: options.ingredients ?? SAMPLE_INGREDIENTS,
            error: options.ingredientsError ?? null,
          })),
        })),
      };
    }
    if (table === "v_ingredient_movements_operational") {
      return {
        select: vi.fn(() => movementQuery),
      };
    }
    throw new Error(`Unexpected table queried: ${table}`);
  });

  return {
    supabase: { from },
    spies: {
      queriedTables,
      orderCalls,
      eqCalls,
      inCalls,
      gteCalls,
      lteCalls,
      rangeCalls,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Ingredient Movement History Service", () => {
  it("allows owner and production_staff to view operational movements with stable sorting and pagination", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce({
      id: "prod-1",
      role: "production_staff",
      status: "active",
    });

    const mock = buildMovementSupabaseMock({ count: 45 });
    createSupabaseServerClientMock.mockResolvedValueOnce(mock.supabase);

    const result = await listIngredientMovements({
      page: "2",
      pageSize: "20",
      type: "stock_in",
      from: "2026-11-01",
      to: "2026-11-30",
    });

    expect(assertAllowedRolesMock).toHaveBeenCalledWith([
      "owner",
      "production_staff",
    ]);
    expect(result.error).toBeNull();
    expect(mock.spies.queriedTables).toEqual([
      "ingredients",
      "v_ingredient_movements_operational",
    ]);
    // Verify stable sort by moved_at DESC, id DESC
    expect(mock.spies.orderCalls).toEqual([
      ["moved_at", { ascending: false }],
      ["id", { ascending: false }],
    ]);
    // Verify bounded range for page 2, size 20 => 20..39
    expect(mock.spies.rangeCalls).toEqual([[20, 39]]);
    expect(mock.spies.eqCalls).toContainEqual(["movement_type", "stock_in"]);
    expect(mock.spies.gteCalls).toContainEqual([
      "moved_at",
      "2026-11-01T00:00:00.000Z",
    ]);
    expect(mock.spies.lteCalls).toContainEqual([
      "moved_at",
      "2026-11-30T23:59:59.999Z",
    ]);

    expect(result.data?.pagination).toEqual({
      page: 2,
      pageSize: 20,
      totalCount: 45,
      totalPages: 3,
      hasPreviousPage: true,
      hasNextPage: true,
    });

    // Verify operational-only fields (no financial valuation fields)
    const first = result.data?.items[0];
    expect(first).toMatchObject({
      ingredient_code: "ING-FLOUR",
      ingredient_name: "Bread Flour",
      base_unit: "g",
      quantity_change: "-250",
      quantity_before: "5000",
      quantity_after: "4750",
      reason: "Spoilage",
      notes: "Damaged sack",
    });
    expect(first).not.toHaveProperty("unit_cost_snapshot");
    expect(first).not.toHaveProperty("value_change");
    expect(first).not.toHaveProperty("total_value");
  });

  it("denies cashier and unauthenticated access without querying Supabase", async () => {
    assertAllowedRolesMock.mockRejectedValueOnce(
      new AuthorizationError(
        "FORBIDDEN",
        "You do not have permission to perform this action."
      )
    );

    const result = await listIngredientMovements({});

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("FORBIDDEN");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("resolves search query by ingredient code/name and short-circuits on zero matches", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce({
      id: "owner-1",
      role: "owner",
      status: "active",
    });

    const mock = buildMovementSupabaseMock({});
    createSupabaseServerClientMock.mockResolvedValueOnce(mock.supabase);

    const emptySearch = await listIngredientMovements({ q: "nonexistent-xyz" });

    expect(emptySearch.error).toBeNull();
    expect(emptySearch.data?.items).toEqual([]);
    expect(emptySearch.data?.pagination.totalCount).toBe(0);
    // Should not query movements when search matched 0 ingredients
    expect(mock.spies.queriedTables).toEqual(["ingredients"]);
  });

  it("rejects invalid filter parameters before querying Supabase", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce({
      id: "owner-1",
      role: "owner",
      status: "active",
    });

    const result = await listIngredientMovements({
      from: "2026-12-01",
      to: "2026-11-01",
    });

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("INVALID_FILTERS");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("fails closed with a safe error when movement query fails", async () => {
    assertAllowedRolesMock.mockResolvedValueOnce({
      id: "owner-1",
      role: "owner",
      status: "active",
    });

    const mock = buildMovementSupabaseMock({
      movements: [],
      movementsError: { code: "42501", message: "permission denied" },
    });
    createSupabaseServerClientMock.mockResolvedValueOnce(mock.supabase);

    const result = await listIngredientMovements({});

    expect(result.data).toBeNull();
    expect(result.error?.code).toBe("FORBIDDEN");
  });
});
