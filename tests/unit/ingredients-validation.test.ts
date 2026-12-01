import { describe, expect, it } from "vitest";
import {
  isValidBaseUnit,
  isValidUuid,
  normalizeIngredientCode,
  validateIngredientInput,
} from "@/lib/validations/ingredients";

describe("Ingredient Validation", () => {
  it("accepts valid ingredient input and normalizes code and name", () => {
    const result = validateIngredientInput({
      code: "  ing-flour_01 ",
      name: "  High-Protein Wheat Flour  ",
      base_unit: "g",
      min_stock_threshold: "5000.25",
    });

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.data).toEqual({
        code: "ING-FLOUR_01",
        name: "High-Protein Wheat Flour",
        base_unit: "g",
        min_stock_threshold: 5000.25,
        min_stock_threshold_decimal: "5000.25",
      });
    }
  });

  it("supports all canonical base units (g, ml, pcs) and defaults blank threshold to 0", () => {
    for (const unit of ["g", "ml", "pcs"] as const) {
      expect(isValidBaseUnit(unit)).toBe(true);
      const result = validateIngredientInput({
        code: `ING_${unit.toUpperCase()}`,
        name: `Sample ${unit}`,
        base_unit: unit,
        min_stock_threshold: "",
      });

      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.data.min_stock_threshold).toBe(0);
        expect(result.data.min_stock_threshold_decimal).toBe("0");
      }
    }
  });

  it("rejects invalid or non-canonical base units such as kg or L", () => {
    expect(isValidBaseUnit("kg")).toBe(false);
    expect(isValidBaseUnit("L")).toBe(false);

    const result = validateIngredientInput({
      code: "ING-FLOUR",
      name: "Wheat Flour",
      base_unit: "kg",
      min_stock_threshold: "10",
    });

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.fieldErrors.base_unit).toBeDefined();
    }
  });

  it("rejects empty, too-short, too-long, or malformed ingredient codes", () => {
    const invalidCodes = [
      "",
      "   ",
      "A",
      "-BAD",
      "_BAD",
      "HAS SPACE",
      "BAD@CODE",
      "A".repeat(33),
    ];

    for (const badCode of invalidCodes) {
      const result = validateIngredientInput({
        code: badCode,
        name: "Granulated Sugar",
        base_unit: "g",
        min_stock_threshold: "100",
      });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.fieldErrors.code).toBeDefined();
      }
    }
  });

  it("rejects empty, whitespace-only, or overly long ingredient names", () => {
    for (const badName of ["", "    ", "X".repeat(121)]) {
      const result = validateIngredientInput({
        code: "ING-SUGAR",
        name: badName,
        base_unit: "g",
        min_stock_threshold: "100",
      });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.fieldErrors.name).toBeDefined();
      }
    }
  });

  it("rejects negative, NaN, Infinity, or overly precise thresholds", () => {
    const invalidThresholds: unknown[] = [
      "-1",
      "-0.001",
      "NaN",
      "Infinity",
      "1.2345",
      "1e5",
      "abc",
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ];

    for (const badThreshold of invalidThresholds) {
      const result = validateIngredientInput({
        code: "ING-BUTTER",
        name: "Unsalted Butter",
        base_unit: "g",
        min_stock_threshold: badThreshold,
      });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.fieldErrors.min_stock_threshold).toBeDefined();
      }
    }
  });

  it("normalizes codes and validates UUID identifiers", () => {
    expect(normalizeIngredientCode(" ing-egg-01 ")).toBe("ING-EGG-01");
    expect(isValidUuid("11111111-1111-4111-8111-111111111111")).toBe(true);
    expect(isValidUuid("not-a-uuid")).toBe(false);
    expect(isValidUuid(null)).toBe(false);
  });
});
