import type { BaseUnit, DecimalString } from "@/types";

/**
 * Canonical raw ingredient base units enforced by PostgreSQL `public.base_unit`.
 */
export const BASE_UNITS: readonly BaseUnit[] = ["g", "ml", "pcs"] as const;

export const BASE_UNIT_LABELS: Record<BaseUnit, string> = {
  g: "Grams (g)",
  ml: "Milliliters (ml)",
  pcs: "Pieces (pcs)",
};

export const BASE_UNIT_SHORT_LABELS: Record<BaseUnit, string> = {
  g: "g",
  ml: "ml",
  pcs: "pcs",
};

/**
 * Matches `chk_ingredients_code_format` in PostgreSQL:
 * 2-32 characters starting with A-Z or 0-9, followed by A-Z, 0-9, _, or -.
 */
export const INGREDIENT_CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,31}$/;

/**
 * Matches `chk_ingredients_name_length`: 1-120 non-blank characters.
 */
export const INGREDIENT_NAME_MIN_LENGTH = 1;
export const INGREDIENT_NAME_MAX_LENGTH = 120;

/**
 * Matches PostgreSQL `numeric(14, 3)` non-negative finite decimals:
 * up to 11 integer digits and up to 3 fractional digits.
 */
export const MIN_STOCK_THRESHOLD_REGEX = /^\d{1,11}(?:\.\d{1,3})?$/;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RawIngredientInput {
  code: unknown;
  name: unknown;
  base_unit: unknown;
  min_stock_threshold: unknown;
}

export interface ValidatedIngredientInput {
  code: string;
  name: string;
  base_unit: BaseUnit;
  min_stock_threshold: number;
  min_stock_threshold_decimal: DecimalString;
}

export interface IngredientFieldErrors {
  code?: string;
  name?: string;
  base_unit?: string;
  min_stock_threshold?: string;
}

export type IngredientValidationResult =
  | { valid: true; data: ValidatedIngredientInput }
  | { valid: false; fieldErrors: IngredientFieldErrors };

export function isValidBaseUnit(value: unknown): value is BaseUnit {
  return (
    typeof value === "string" &&
    (BASE_UNITS as readonly string[]).includes(value)
  );
}

export function normalizeIngredientCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function normalizeIngredientName(raw: string): string {
  return raw.trim();
}

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

/**
 * Validates ingredient master data against the authoritative `public.ingredients`
 * PostgreSQL constraints (`code`, `name`, `base_unit`, `min_stock_threshold`).
 */
export function validateIngredientInput(
  input: RawIngredientInput
): IngredientValidationResult {
  const fieldErrors: IngredientFieldErrors = {};

  // 1. Code
  const rawCode = typeof input.code === "string" ? input.code : "";
  const code = normalizeIngredientCode(rawCode);
  if (code.length === 0) {
    fieldErrors.code = "Ingredient code is required.";
  } else if (!INGREDIENT_CODE_REGEX.test(code)) {
    fieldErrors.code =
      "Code must be 2–32 characters using uppercase letters, numbers, hyphens, or underscores (starting with a letter or number).";
  }

  // 2. Name
  const rawName = typeof input.name === "string" ? input.name : "";
  const name = normalizeIngredientName(rawName);
  if (name.length < INGREDIENT_NAME_MIN_LENGTH) {
    fieldErrors.name = "Ingredient name is required.";
  } else if (name.length > INGREDIENT_NAME_MAX_LENGTH) {
    fieldErrors.name = `Ingredient name must be ${INGREDIENT_NAME_MAX_LENGTH} characters or fewer.`;
  }

  // 3. Base unit
  const rawUnit =
    typeof input.base_unit === "string" ? input.base_unit.trim() : "";
  let baseUnit: BaseUnit | null = null;
  if (rawUnit.length === 0) {
    fieldErrors.base_unit = "Base unit is required.";
  } else if (!isValidBaseUnit(rawUnit)) {
    fieldErrors.base_unit = "Base unit must be g, ml, or pcs.";
  } else {
    baseUnit = rawUnit;
  }

  // 4. Minimum stock threshold
  let thresholdNumber: number | null = null;
  let thresholdDecimal: DecimalString | null = null;

  if (
    input.min_stock_threshold === null ||
    input.min_stock_threshold === undefined ||
    (typeof input.min_stock_threshold === "string" &&
      input.min_stock_threshold.trim().length === 0)
  ) {
    // Default matches PostgreSQL DEFAULT 0 when omitted or left blank
    thresholdNumber = 0;
    thresholdDecimal = "0";
  } else if (typeof input.min_stock_threshold === "number") {
    if (!Number.isFinite(input.min_stock_threshold)) {
      fieldErrors.min_stock_threshold =
        "Minimum stock threshold must be a finite non-negative number.";
    } else {
      const thresholdRaw = String(input.min_stock_threshold);
      if (!MIN_STOCK_THRESHOLD_REGEX.test(thresholdRaw)) {
        fieldErrors.min_stock_threshold =
          "Minimum stock threshold must be a non-negative number with up to 3 decimal places.";
      } else {
        thresholdNumber = input.min_stock_threshold;
        thresholdDecimal = thresholdRaw;
      }
    }
  } else if (typeof input.min_stock_threshold === "string") {
    const thresholdRaw = input.min_stock_threshold.trim();
    if (!MIN_STOCK_THRESHOLD_REGEX.test(thresholdRaw)) {
      fieldErrors.min_stock_threshold =
        "Minimum stock threshold must be a non-negative number with up to 3 decimal places.";
    } else {
      const parsed = Number(thresholdRaw);
      if (!Number.isFinite(parsed) || parsed < 0) {
        fieldErrors.min_stock_threshold =
          "Minimum stock threshold must be zero or greater.";
      } else {
        thresholdNumber = parsed;
        thresholdDecimal = thresholdRaw;
      }
    }
  } else {
    fieldErrors.min_stock_threshold =
      "Minimum stock threshold must be a valid non-negative number.";
  }

  if (
    Object.keys(fieldErrors).length > 0 ||
    baseUnit === null ||
    thresholdNumber === null ||
    thresholdDecimal === null
  ) {
    return { valid: false, fieldErrors };
  }

  return {
    valid: true,
    data: {
      code,
      name,
      base_unit: baseUnit,
      min_stock_threshold: thresholdNumber,
      min_stock_threshold_decimal: thresholdDecimal,
    },
  };
}
