import { describe, expect, it } from "vitest";
import {
  isValidUuid,
  normalizeProductCode,
  validateProductInput,
} from "@/lib/validations/products";

describe("Product Validation", () => {
  it("accepts valid product input and normalizes code, name, and description", () => {
    const result = validateProductInput({
      code: "  prd-croissant_01 ",
      name: "  Butter Croissant  ",
      description: "  Flaky French-style butter pastry  ",
      selling_price: "18500.50",
      min_stock_threshold: "10",
    });

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.data).toEqual({
        code: "PRD-CROISSANT_01",
        name: "Butter Croissant",
        description: "Flaky French-style butter pastry",
        selling_price: 18500.5,
        selling_price_decimal: "18500.50",
        min_stock_threshold: 10,
      });
    }
  });

  it("allows blank optional description and defaults blank min_stock_threshold to 0", () => {
    const result = validateProductInput({
      code: "PRD-DONUT",
      name: "Glazed Donut",
      description: "   ",
      selling_price: "12000",
      min_stock_threshold: "",
    });

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.data.description).toBeNull();
      expect(result.data.min_stock_threshold).toBe(0);
    }
  });

  it("rejects empty, too-short, too-long, or malformed product codes", () => {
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
      const result = validateProductInput({
        code: badCode,
        name: "Sourdough Loaf",
        selling_price: "35000",
      });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.fieldErrors.code).toBeDefined();
      }
    }
  });

  it("rejects blank or overly long product names and overly long descriptions", () => {
    for (const badName of ["", "    ", "N".repeat(121)]) {
      const result = validateProductInput({
        code: "PRD-CAKE",
        name: badName,
        selling_price: "45000",
      });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.fieldErrors.name).toBeDefined();
      }
    }

    const longDescResult = validateProductInput({
      code: "PRD-CAKE",
      name: "Chocolate Cake",
      description: "D".repeat(501),
      selling_price: "45000",
    });
    expect(longDescResult.valid).toBe(false);
    if (!longDescResult.valid) {
      expect(longDescResult.fieldErrors.description).toBeDefined();
    }
  });

  it("rejects zero, negative, NaN, Infinity, or overly precise selling prices", () => {
    const invalidPrices: unknown[] = [
      "",
      "0",
      "0.00",
      "-15000",
      "NaN",
      "Infinity",
      "-Infinity",
      "18000.123",
      "1e5",
      "abc",
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ];

    for (const badPrice of invalidPrices) {
      const result = validateProductInput({
        code: "PRD-BREAD",
        name: "Milk Bread",
        selling_price: badPrice,
      });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.fieldErrors.selling_price).toBeDefined();
      }
    }
  });

  it("rejects negative, fractional, NaN, or Infinity min_stock_threshold values", () => {
    const invalidThresholds: unknown[] = [
      "-1",
      "2.5",
      "NaN",
      "Infinity",
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ];

    for (const badMin of invalidThresholds) {
      const result = validateProductInput({
        code: "PRD-BREAD",
        name: "Milk Bread",
        selling_price: "25000",
        min_stock_threshold: badMin,
      });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.fieldErrors.min_stock_threshold).toBeDefined();
      }
    }
  });

  it("normalizes codes and validates UUID identifiers", () => {
    expect(normalizeProductCode(" prd-cake-01 ")).toBe("PRD-CAKE-01");
    expect(isValidUuid("11111111-1111-4111-8111-111111111111")).toBe(true);
    expect(isValidUuid("not-a-uuid")).toBe(false);
  });
});
