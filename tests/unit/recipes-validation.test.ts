import { describe, expect, it } from "vitest";
import { validateRecipeInput } from "@/lib/validations/recipes";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const FLOUR_ID = "22222222-2222-4222-8222-222222222222";
const BUTTER_ID = "33333333-3333-4333-8333-333333333333";

describe("Recipe Validation", () => {
  it("accepts a valid multi-ingredient recipe with positive batch output", () => {
    const result = validateRecipeInput({
      product_id: PRODUCT_ID,
      batch_output_quantity: "10",
      items: [
        { ingredient_id: FLOUR_ID, quantity_required: "1000" },
        { ingredient_id: BUTTER_ID, quantity_required: "300.25" },
      ],
    });

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.data).toEqual({
        product_id: PRODUCT_ID,
        batch_output_quantity: 10,
        items: [
          {
            ingredient_id: FLOUR_ID,
            quantity_required: 1000,
            quantity_required_decimal: "1000",
          },
          {
            ingredient_id: BUTTER_ID,
            quantity_required: 300.25,
            quantity_required_decimal: "300.25",
          },
        ],
      });
    }
  });

  it("rejects empty ingredient list", () => {
    const result = validateRecipeInput({
      product_id: PRODUCT_ID,
      batch_output_quantity: "10",
      items: [],
    });

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.fieldErrors.items).toBeDefined();
    }
  });

  it("rejects duplicate ingredients within a single recipe", () => {
    const result = validateRecipeInput({
      product_id: PRODUCT_ID,
      batch_output_quantity: "10",
      items: [
        { ingredient_id: FLOUR_ID, quantity_required: "500" },
        { ingredient_id: FLOUR_ID, quantity_required: "250" },
      ],
    });

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.fieldErrors.itemErrors?.[1]?.ingredient_id).toContain(
        "Duplicate"
      );
    }
  });

  it("rejects zero, negative, fractional, NaN, and Infinity batch output quantities", () => {
    const invalidOutputs: unknown[] = [
      "",
      "0",
      "-5",
      "2.5",
      "NaN",
      "Infinity",
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ];

    for (const badOutput of invalidOutputs) {
      const result = validateRecipeInput({
        product_id: PRODUCT_ID,
        batch_output_quantity: badOutput,
        items: [{ ingredient_id: FLOUR_ID, quantity_required: "500" }],
      });

      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.fieldErrors.batch_output_quantity).toBeDefined();
      }
    }
  });

  it("rejects zero, negative, NaN, Infinity, and over-precision ingredient quantities", () => {
    const invalidQuantities: unknown[] = [
      "",
      "0",
      "0.000",
      "-100",
      "NaN",
      "Infinity",
      "-Infinity",
      "1.2345",
      "1e4",
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ];

    for (const badQty of invalidQuantities) {
      const result = validateRecipeInput({
        product_id: PRODUCT_ID,
        batch_output_quantity: "10",
        items: [{ ingredient_id: FLOUR_ID, quantity_required: badQty }],
      });

      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.fieldErrors.itemErrors?.[0]?.quantity_required).toBeDefined();
      }
    }
  });

  it("rejects invalid product and ingredient UUIDs", () => {
    const result = validateRecipeInput({
      product_id: "not-a-uuid",
      batch_output_quantity: "10",
      items: [{ ingredient_id: "bad-ing-id", quantity_required: "100" }],
    });

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.fieldErrors.product_id).toBeDefined();
      expect(result.fieldErrors.itemErrors?.[0]?.ingredient_id).toBeDefined();
    }
  });
});
