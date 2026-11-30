import { describe, expect, it } from "vitest";
import {
  computePreviewAdjustedQuantity,
  computePreviewIntakeTotal,
  validateStockAdjustmentInput,
  validateStockIntakeInput,
} from "@/lib/validations/stock";

const VALID_INGREDIENT_ID = "11111111-1111-4111-8111-111111111111";
const VALID_IDEMPOTENCY_KEY = "22222222-2222-4222-8222-222222222222";

describe("Stock Intake Validation", () => {
  it("accepts valid intake input with optional supplier and notes", () => {
    const result = validateStockIntakeInput({
      ingredient_id: VALID_INGREDIENT_ID,
      quantity: "5000.25",
      unit_cost: "15.5025",
      supplier_name: "  PT Bogasari  ",
      notes: "  Invoice #001  ",
      idempotency_key: VALID_IDEMPOTENCY_KEY,
    });

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.data).toEqual({
        ingredient_id: VALID_INGREDIENT_ID,
        quantity: 5000.25,
        quantity_decimal: "5000.25",
        unit_cost: 15.5025,
        unit_cost_decimal: "15.5025",
        supplier_name: "PT Bogasari",
        notes: "Invoice #001",
        idempotency_key: VALID_IDEMPOTENCY_KEY,
      });
    }
  });

  it("rejects zero, negative, NaN, Infinity, and over-precision intake quantities", () => {
    const invalidValues: unknown[] = [
      "",
      "0",
      "0.000",
      "-10",
      "NaN",
      "Infinity",
      "-Infinity",
      "1.2345",
      "1e4",
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ];

    for (const badQty of invalidValues) {
      const result = validateStockIntakeInput({
        ingredient_id: VALID_INGREDIENT_ID,
        quantity: badQty,
        unit_cost: "12.5",
        idempotency_key: VALID_IDEMPOTENCY_KEY,
      });

      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.fieldErrors.quantity).toBeDefined();
      }
    }
  });

  it("rejects zero, negative, NaN, Infinity, and over-precision unit costs", () => {
    const invalidCosts: unknown[] = [
      "",
      "0",
      "-5",
      "NaN",
      "Infinity",
      "10.12345",
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ];

    for (const badCost of invalidCosts) {
      const result = validateStockIntakeInput({
        ingredient_id: VALID_INGREDIENT_ID,
        quantity: "100",
        unit_cost: badCost,
        idempotency_key: VALID_IDEMPOTENCY_KEY,
      });

      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.fieldErrors.unit_cost).toBeDefined();
      }
    }
  });

  it("rejects invalid UUIDs and overly long supplier or notes", () => {
    const result = validateStockIntakeInput({
      ingredient_id: "not-a-uuid",
      quantity: "100",
      unit_cost: "10",
      supplier_name: "S".repeat(121),
      notes: "N".repeat(301),
      idempotency_key: "bad-key",
    });

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.fieldErrors.ingredient_id).toBeDefined();
      expect(result.fieldErrors.idempotency_key).toBeDefined();
      expect(result.fieldErrors.supplier_name).toBeDefined();
      expect(result.fieldErrors.notes).toBeDefined();
    }
  });

  it("computes preview intake total only for valid positive decimals", () => {
    expect(computePreviewIntakeTotal("1000", "15.5")).toBe(15500);
    expect(computePreviewIntakeTotal("0", "15.5")).toBeNull();
    expect(computePreviewIntakeTotal("-5", "15.5")).toBeNull();
    expect(computePreviewIntakeTotal("NaN", "15.5")).toBeNull();
  });
});

describe("Stock Adjustment Validation", () => {
  it("accepts valid increase and decrease adjustment inputs", () => {
    for (const direction of ["increase", "decrease"] as const) {
      const result = validateStockAdjustmentInput({
        ingredient_id: VALID_INGREDIENT_ID,
        direction,
        quantity: "250.5",
        reason: "  Physical count correction  ",
        notes: "  End-of-day audit  ",
        idempotency_key: VALID_IDEMPOTENCY_KEY,
      });

      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.data.direction).toBe(direction);
        expect(result.data.reason).toBe("Physical count correction");
        expect(result.data.notes).toBe("End-of-day audit");
      }
    }
  });

  it("rejects missing reason, invalid direction, and invalid quantities", () => {
    const result = validateStockAdjustmentInput({
      ingredient_id: VALID_INGREDIENT_ID,
      direction: "overwrite",
      quantity: "NaN",
      reason: "   ",
      idempotency_key: VALID_IDEMPOTENCY_KEY,
    });

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.fieldErrors.direction).toBeDefined();
      expect(result.fieldErrors.quantity).toBeDefined();
      expect(result.fieldErrors.reason).toBeDefined();
    }
  });

  it("computes resulting stock preview and flags negative outcomes", () => {
    expect(computePreviewAdjustedQuantity("1000", "increase", "250.5")).toEqual({
      resultingQuantity: 1250.5,
      wouldGoNegative: false,
    });

    expect(computePreviewAdjustedQuantity("1000", "decrease", "1000")).toEqual({
      resultingQuantity: 0,
      wouldGoNegative: false,
    });

    expect(
      computePreviewAdjustedQuantity("1000", "decrease", "1000.001")
    ).toEqual({
      resultingQuantity: -0.001,
      wouldGoNegative: true,
    });

    expect(
      computePreviewAdjustedQuantity("1000", "decrease", "Infinity")
    ).toBeNull();
  });
});
