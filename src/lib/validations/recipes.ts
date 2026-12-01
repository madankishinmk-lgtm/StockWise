import { isValidUuid } from "@/lib/validations/ingredients";
import type { DecimalString } from "@/types";

/**
 * Matches positive finite PostgreSQL numeric(14, 3): up to 11 integer digits,
 * up to 3 fractional digits.
 */
export const RECIPE_QUANTITY_REGEX = /^\d{1,11}(?:\.\d{1,3})?$/;

/**
 * Matches positive 32-bit PostgreSQL integer for batch_output_quantity.
 */
export const BATCH_OUTPUT_REGEX = /^\d{1,9}$/;
export const MAX_BATCH_OUTPUT_QUANTITY = 2_147_483_647;

export interface RawRecipeIngredientLine {
  ingredient_id: unknown;
  quantity_required: unknown;
}

export interface RawRecipeInput {
  product_id: unknown;
  batch_output_quantity: unknown;
  items: unknown;
}

export interface ValidatedRecipeIngredientLine {
  ingredient_id: string;
  quantity_required: number;
  quantity_required_decimal: DecimalString;
}

export interface ValidatedRecipeInput {
  product_id: string;
  batch_output_quantity: number;
  items: ValidatedRecipeIngredientLine[];
}

export interface RecipeFieldErrors {
  product_id?: string;
  batch_output_quantity?: string;
  items?: string;
  itemErrors?: Record<number, { ingredient_id?: string; quantity_required?: string }>;
}

export type RecipeValidationResult =
  | { valid: true; data: ValidatedRecipeInput }
  | { valid: false; fieldErrors: RecipeFieldErrors };

export { isValidUuid };

/**
 * Validates a complete product recipe payload:
 * - Valid product UUID
 * - Strictly positive integer batch output quantity (pieces per batch)
 * - Non-empty ingredient list with no duplicate ingredient IDs
 * - Positive, finite decimal quantities (up to 3 decimal places, matching numeric(14,3))
 */
export function validateRecipeInput(
  input: RawRecipeInput
): RecipeValidationResult {
  const fieldErrors: RecipeFieldErrors = {};

  // 1. Product ID
  const productId = isValidUuid(input.product_id)
    ? input.product_id.trim()
    : null;
  if (!productId) {
    fieldErrors.product_id = "Please select a valid finished product.";
  }

  // 2. Batch output quantity (strictly > 0 integer)
  let batchOutput: number | null = null;
  if (typeof input.batch_output_quantity === "number") {
    if (
      !Number.isInteger(input.batch_output_quantity) ||
      input.batch_output_quantity <= 0 ||
      input.batch_output_quantity > MAX_BATCH_OUTPUT_QUANTITY
    ) {
      fieldErrors.batch_output_quantity =
        "Batch output quantity must be a whole number greater than zero.";
    } else {
      batchOutput = input.batch_output_quantity;
    }
  } else if (typeof input.batch_output_quantity === "string") {
    const rawBatch = input.batch_output_quantity.trim();
    if (rawBatch.length === 0) {
      fieldErrors.batch_output_quantity = "Batch output quantity is required.";
    } else if (!BATCH_OUTPUT_REGEX.test(rawBatch)) {
      fieldErrors.batch_output_quantity =
        "Batch output quantity must be a whole number greater than zero.";
    } else {
      const parsed = Number.parseInt(rawBatch, 10);
      if (
        !Number.isSafeInteger(parsed) ||
        parsed <= 0 ||
        parsed > MAX_BATCH_OUTPUT_QUANTITY
      ) {
        fieldErrors.batch_output_quantity =
          "Batch output quantity must be a whole number greater than zero.";
      } else {
        batchOutput = parsed;
      }
    }
  } else {
    fieldErrors.batch_output_quantity = "Batch output quantity is required.";
  }

  // 3. Ingredient lines
  if (!Array.isArray(input.items) || input.items.length === 0) {
    fieldErrors.items = "A recipe must include at least one raw ingredient.";
    return { valid: false, fieldErrors };
  }

  const itemErrors: Record<
    number,
    { ingredient_id?: string; quantity_required?: string }
  > = {};
  const validatedItems: ValidatedRecipeIngredientLine[] = [];
  const seenIngredientIds = new Set<string>();

  input.items.forEach((rawLine, index) => {
    const lineError: { ingredient_id?: string; quantity_required?: string } = {};

    if (!rawLine || typeof rawLine !== "object") {
      lineError.ingredient_id = "Invalid ingredient line.";
      itemErrors[index] = lineError;
      return;
    }

    const line = rawLine as RawRecipeIngredientLine;
    const ingId = isValidUuid(line.ingredient_id)
      ? line.ingredient_id.trim()
      : null;

    if (!ingId) {
      lineError.ingredient_id = "Please select a valid ingredient.";
    } else if (seenIngredientIds.has(ingId)) {
      lineError.ingredient_id =
        "Duplicate ingredient. Each ingredient may appear only once per recipe.";
    } else {
      seenIngredientIds.add(ingId);
    }

    let qtyNum: number | null = null;
    let qtyDec: DecimalString | null = null;

    if (typeof line.quantity_required === "number") {
      if (!Number.isFinite(line.quantity_required)) {
        lineError.quantity_required =
          "Quantity must be a finite number greater than zero.";
      } else {
        const rawStr = String(line.quantity_required);
        if (
          !RECIPE_QUANTITY_REGEX.test(rawStr) ||
          line.quantity_required <= 0
        ) {
          lineError.quantity_required =
            "Quantity must be greater than zero with up to 3 decimal places.";
        } else {
          qtyNum = line.quantity_required;
          qtyDec = rawStr;
        }
      }
    } else if (typeof line.quantity_required === "string") {
      const rawStr = line.quantity_required.trim();
      if (rawStr.length === 0) {
        lineError.quantity_required = "Quantity is required.";
      } else if (!RECIPE_QUANTITY_REGEX.test(rawStr)) {
        lineError.quantity_required =
          "Quantity must be a positive number with up to 3 decimal places.";
      } else {
        const parsed = Number(rawStr);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          lineError.quantity_required = "Quantity must be greater than zero.";
        } else {
          qtyNum = parsed;
          qtyDec = rawStr;
        }
      }
    } else {
      lineError.quantity_required = "Quantity is required.";
    }

    if (Object.keys(lineError).length > 0) {
      itemErrors[index] = lineError;
    } else if (ingId && qtyNum !== null && qtyDec !== null) {
      validatedItems.push({
        ingredient_id: ingId,
        quantity_required: qtyNum,
        quantity_required_decimal: qtyDec,
      });
    }
  });

  if (Object.keys(itemErrors).length > 0) {
    fieldErrors.itemErrors = itemErrors;
    fieldErrors.items = "Please correct the highlighted ingredient lines.";
  }

  if (
    Object.keys(fieldErrors).length > 0 ||
    !productId ||
    batchOutput === null
  ) {
    return { valid: false, fieldErrors };
  }

  return {
    valid: true,
    data: {
      product_id: productId,
      batch_output_quantity: batchOutput,
      items: validatedItems,
    },
  };
}
