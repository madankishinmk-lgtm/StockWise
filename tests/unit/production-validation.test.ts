import { describe, expect, it } from "vitest";
import {
  computeProductionPreview,
  DEFAULT_PRODUCTION_PAGE_SIZE,
  MAX_PRODUCTION_PAGE_SIZE,
  validateProductionHistoryFilters,
  validateProductionInput,
} from "@/lib/validations/production";

const VALID_PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const VALID_IDEM_KEY = "prod-11111111-1111-4111-8111-111111111111";

describe("Production Input Validation", () => {
  it("accepts valid production input with optional notes", () => {
    const result = validateProductionInput({
      product_id: VALID_PRODUCT_ID,
      batch_count: "3",
      idempotency_key: VALID_IDEM_KEY,
      notes: "  Morning croissant bake  ",
    });

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.data).toEqual({
        product_id: VALID_PRODUCT_ID,
        batch_count: 3,
        idempotency_key: VALID_IDEM_KEY,
        notes: "Morning croissant bake",
      });
    }
  });

  it("allows omitted or blank optional notes", () => {
    const result = validateProductionInput({
      product_id: VALID_PRODUCT_ID,
      batch_count: 2,
      idempotency_key: VALID_IDEM_KEY,
      notes: "   ",
    });

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.data.notes).toBeNull();
    }
  });

  it("rejects invalid product IDs", () => {
    const result = validateProductionInput({
      product_id: "not-a-uuid",
      batch_count: "1",
      idempotency_key: VALID_IDEM_KEY,
    });

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.fieldErrors.product_id).toBeDefined();
    }
  });

  it("rejects zero, negative, non-integer, NaN, and Infinity batch counts", () => {
    const invalidCounts: unknown[] = [
      "",
      "0",
      "-2",
      "1.5",
      "NaN",
      "Infinity",
      0,
      -1,
      2.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ];

    for (const badCount of invalidCounts) {
      const result = validateProductionInput({
        product_id: VALID_PRODUCT_ID,
        batch_count: badCount,
        idempotency_key: VALID_IDEM_KEY,
      });

      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.fieldErrors.batch_count).toBeDefined();
      }
    }
  });

  it("rejects invalid idempotency keys and notes exceeding 500 chars", () => {
    const shortKey = validateProductionInput({
      product_id: VALID_PRODUCT_ID,
      batch_count: "1",
      idempotency_key: "short",
      notes: "N".repeat(501),
    });

    expect(shortKey.valid).toBe(false);
    if (!shortKey.valid) {
      expect(shortKey.fieldErrors.idempotency_key).toBeDefined();
      expect(shortKey.fieldErrors.notes).toBeDefined();
    }

    const tooLongKey = validateProductionInput({
      product_id: VALID_PRODUCT_ID,
      batch_count: "1",
      idempotency_key: "k".repeat(129),
    });
    expect(tooLongKey.valid).toBe(false);
  });

  it("validates production history pagination filters", () => {
    const defaults = validateProductionHistoryFilters({});
    expect(defaults.valid).toBe(true);
    if (defaults.valid) {
      expect(defaults.filters).toEqual({
        page: 1,
        pageSize: DEFAULT_PRODUCTION_PAGE_SIZE,
      });
    }

    expect(validateProductionHistoryFilters({ page: "0" }).valid).toBe(false);
    expect(
      validateProductionHistoryFilters({
        pageSize: String(MAX_PRODUCTION_PAGE_SIZE + 1),
      }).valid
    ).toBe(false);
  });

  it("computes scaled production preview and flags insufficient stock accurately", () => {
    const ingredients = [
      {
        ingredient_id: "ing-1",
        ingredient_code: "ING-FLOUR",
        ingredient_name: "Bread Flour",
        base_unit: "g" as const,
        quantity_per_batch: "1000",
        available_stock: "2500",
      },
      {
        ingredient_id: "ing-2",
        ingredient_code: "ING-BUTTER",
        ingredient_name: "Butter",
        base_unit: "g" as const,
        quantity_per_batch: "300",
        available_stock: "900",
      },
    ];

    const okPreview = computeProductionPreview("2", 10, ingredients);
    expect(okPreview).not.toBeNull();
    expect(okPreview?.quantity_produced).toBe(20);
    expect(okPreview?.has_insufficient_stock).toBe(false);
    expect(okPreview?.rows[0]).toMatchObject({
      total_required: 2000,
      remaining_stock: 500,
      sufficient: true,
    });

    const insufficientPreview = computeProductionPreview("3", 10, ingredients);
    expect(insufficientPreview?.quantity_produced).toBe(30);
    expect(insufficientPreview?.has_insufficient_stock).toBe(true);
    expect(insufficientPreview?.rows[0]).toMatchObject({
      total_required: 3000,
      remaining_stock: -500,
      sufficient: false,
    });

    expect(computeProductionPreview("0", 10, ingredients)).toBeNull();
  });
});
