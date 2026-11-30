import { describe, expect, it } from "vitest";
import { canAccessRoute, isProtectedPath } from "@/lib/auth/roles";
import {
  DEFAULT_MOVEMENT_PAGE_SIZE,
  MAX_MOVEMENT_PAGE_SIZE,
  parseMovementNotes,
  validateMovementHistoryFilters,
} from "@/lib/validations/movements";

const VALID_UUID = "11111111-1111-4111-8111-111111111111";

describe("Ingredient Movement History Validation & RBAC Route Mapping", () => {
  it("inherits /ingredients RBAC permissions for /ingredients/movements", () => {
    expect(isProtectedPath("/ingredients/movements")).toBe(true);
    expect(canAccessRoute("owner", "/ingredients/movements")).toBe(true);
    expect(canAccessRoute("production_staff", "/ingredients/movements")).toBe(
      true
    );
    expect(canAccessRoute("cashier", "/ingredients/movements")).toBe(false);
    expect(canAccessRoute("unknown", "/ingredients/movements")).toBe(false);
  });

  it("returns safe defaults when no filters are supplied", () => {
    const result = validateMovementHistoryFilters({});

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.filters).toEqual({
        q: "",
        ingredientId: null,
        movementType: null,
        dateFrom: null,
        dateTo: null,
        page: 1,
        pageSize: DEFAULT_MOVEMENT_PAGE_SIZE,
      });
    }
  });

  it("validates complete filter, date range, and pagination parameters", () => {
    const result = validateMovementHistoryFilters({
      q: "  flour  ",
      ingredient: VALID_UUID,
      type: "stock_in",
      from: "2026-11-01",
      to: "2026-11-30",
      page: "2",
      pageSize: "25",
    });

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.filters).toEqual({
        q: "flour",
        ingredientId: VALID_UUID,
        movementType: "stock_in",
        dateFrom: "2026-11-01",
        dateTo: "2026-11-30",
        page: 2,
        pageSize: 25,
      });
    }
  });

  it("rejects invalid UUID, movement type, calendar dates, reversed date ranges, and unbounded page sizes", () => {
    expect(
      validateMovementHistoryFilters({ ingredient: "bad-id" }).valid
    ).toBe(false);
    expect(
      validateMovementHistoryFilters({ type: "fabricated_type" }).valid
    ).toBe(false);
    expect(
      validateMovementHistoryFilters({ from: "2026-02-30" }).valid
    ).toBe(false);
    expect(
      validateMovementHistoryFilters({
        from: "2026-11-30",
        to: "2026-11-01",
      }).valid
    ).toBe(false);
    expect(validateMovementHistoryFilters({ page: "0" }).valid).toBe(false);
    expect(
      validateMovementHistoryFilters({
        pageSize: String(MAX_MOVEMENT_PAGE_SIZE + 1),
      }).valid
    ).toBe(false);
  });

  it("parses structured Supplier and Reason prefixes without inventing data", () => {
    expect(
      parseMovementNotes("stock_in", "Supplier: Bogasari | Invoice #42")
    ).toEqual({
      supplier: "Bogasari",
      reason: null,
      notes: "Invoice #42",
    });

    expect(parseMovementNotes("stock_in", "Supplier: Mill Co")).toEqual({
      supplier: "Mill Co",
      reason: null,
      notes: null,
    });

    expect(
      parseMovementNotes("adjustment_out", "Reason: Spoilage | Damaged bag")
    ).toEqual({
      supplier: null,
      reason: "Spoilage",
      notes: "Damaged bag",
    });

    expect(parseMovementNotes("production_consumption", "Batch #1")).toEqual({
      supplier: null,
      reason: null,
      notes: "Batch #1",
    });

    expect(parseMovementNotes("stock_in", null)).toEqual({
      supplier: null,
      reason: null,
      notes: null,
    });
  });
});
