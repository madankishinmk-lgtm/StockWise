import { isValidUuid } from "@/lib/validations/ingredients";
import type { DecimalString } from "@/types";

/**
 * Matches `chk_products_code_format` in PostgreSQL:
 * 2-32 characters starting with A-Z or 0-9, followed by A-Z, 0-9, _, or -.
 */
export const PRODUCT_CODE_REGEX = /^[A-Z0-9][A-Z0-9_-]{1,31}$/;

/**
 * Matches `chk_products_name_length`: 1-120 non-blank characters.
 */
export const PRODUCT_NAME_MIN_LENGTH = 1;
export const PRODUCT_NAME_MAX_LENGTH = 120;

/**
 * Matches `chk_products_description_length`: optional, max 500 characters.
 */
export const PRODUCT_DESCRIPTION_MAX_LENGTH = 500;

/**
 * Matches PostgreSQL `numeric(16, 2)` positive IDR selling price:
 * up to 14 integer digits and up to 2 fractional digits.
 */
export const SELLING_PRICE_REGEX = /^\d{1,14}(?:\.\d{1,2})?$/;

/**
 * Matches non-negative 32-bit PostgreSQL INTEGER for `min_stock_threshold`.
 */
export const PRODUCT_MIN_STOCK_REGEX = /^\d{1,9}$/;
export const MAX_PRODUCT_MIN_STOCK = 2_147_483_647;

export interface RawProductInput {
  code: unknown;
  name: unknown;
  description?: unknown;
  selling_price: unknown;
  min_stock_threshold?: unknown;
}

export interface ValidatedProductInput {
  code: string;
  name: string;
  description: string | null;
  selling_price: number;
  selling_price_decimal: DecimalString;
  min_stock_threshold: number;
}

export interface ProductFieldErrors {
  code?: string;
  name?: string;
  description?: string;
  selling_price?: string;
  min_stock_threshold?: string;
}

export type ProductValidationResult =
  | { valid: true; data: ValidatedProductInput }
  | { valid: false; fieldErrors: ProductFieldErrors };

export function normalizeProductCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function normalizeProductName(raw: string): string {
  return raw.trim();
}

export { isValidUuid };

/**
 * Validates product master data against the authoritative `public.products`
 * PostgreSQL constraints (`code`, `name`, `description`, `selling_price > 0`,
 * `min_stock_threshold >= 0` integer).
 */
export function validateProductInput(
  input: RawProductInput
): ProductValidationResult {
  const fieldErrors: ProductFieldErrors = {};

  // 1. Code
  const rawCode = typeof input.code === "string" ? input.code : "";
  const code = normalizeProductCode(rawCode);
  if (code.length === 0) {
    fieldErrors.code = "Product code is required.";
  } else if (!PRODUCT_CODE_REGEX.test(code)) {
    fieldErrors.code =
      "Code must be 2–32 characters using uppercase letters, numbers, hyphens, or underscores (starting with a letter or number).";
  }

  // 2. Name
  const rawName = typeof input.name === "string" ? input.name : "";
  const name = normalizeProductName(rawName);
  if (name.length < PRODUCT_NAME_MIN_LENGTH) {
    fieldErrors.name = "Product name is required.";
  } else if (name.length > PRODUCT_NAME_MAX_LENGTH) {
    fieldErrors.name = `Product name must be ${PRODUCT_NAME_MAX_LENGTH} characters or fewer.`;
  }

  // 3. Description (optional)
  let description: string | null = null;
  if (input.description !== undefined && input.description !== null) {
    if (typeof input.description !== "string") {
      fieldErrors.description = "Description must be text.";
    } else {
      const trimmedDesc = input.description.trim();
      if (trimmedDesc.length > PRODUCT_DESCRIPTION_MAX_LENGTH) {
        fieldErrors.description = `Description must be ${PRODUCT_DESCRIPTION_MAX_LENGTH} characters or fewer.`;
      } else if (trimmedDesc.length > 0) {
        description = trimmedDesc;
      }
    }
  }

  // 4. Selling price (IDR, strictly > 0, finite, up to 2 decimals)
  let priceNumber: number | null = null;
  let priceDecimal: DecimalString | null = null;

  if (typeof input.selling_price === "number") {
    if (!Number.isFinite(input.selling_price)) {
      fieldErrors.selling_price =
        "Selling price must be a finite amount greater than zero.";
    } else {
      const rawStr = String(input.selling_price);
      if (!SELLING_PRICE_REGEX.test(rawStr) || input.selling_price <= 0) {
        fieldErrors.selling_price =
          "Selling price must be greater than zero with up to 2 decimal places.";
      } else {
        priceNumber = input.selling_price;
        priceDecimal = rawStr;
      }
    }
  } else if (typeof input.selling_price === "string") {
    const rawStr = input.selling_price.trim();
    if (rawStr.length === 0) {
      fieldErrors.selling_price = "Selling price is required.";
    } else if (!SELLING_PRICE_REGEX.test(rawStr)) {
      fieldErrors.selling_price =
        "Selling price must be a positive amount with up to 2 decimal places.";
    } else {
      const parsed = Number(rawStr);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        fieldErrors.selling_price = "Selling price must be greater than zero.";
      } else {
        priceNumber = parsed;
        priceDecimal = rawStr;
      }
    }
  } else {
    fieldErrors.selling_price = "Selling price is required.";
  }

  // 5. Minimum stock threshold (integer >= 0, defaults to 0 when omitted/blank)
  let minStockThreshold: number | null = null;
  if (
    input.min_stock_threshold === undefined ||
    input.min_stock_threshold === null ||
    (typeof input.min_stock_threshold === "string" &&
      input.min_stock_threshold.trim().length === 0)
  ) {
    minStockThreshold = 0;
  } else if (typeof input.min_stock_threshold === "number") {
    if (
      !Number.isInteger(input.min_stock_threshold) ||
      input.min_stock_threshold < 0 ||
      input.min_stock_threshold > MAX_PRODUCT_MIN_STOCK
    ) {
      fieldErrors.min_stock_threshold =
        "Minimum stock threshold must be a whole number zero or greater.";
    } else {
      minStockThreshold = input.min_stock_threshold;
    }
  } else if (typeof input.min_stock_threshold === "string") {
    const rawMin = input.min_stock_threshold.trim();
    if (!PRODUCT_MIN_STOCK_REGEX.test(rawMin)) {
      fieldErrors.min_stock_threshold =
        "Minimum stock threshold must be a whole number zero or greater.";
    } else {
      const parsed = Number.parseInt(rawMin, 10);
      if (
        !Number.isSafeInteger(parsed) ||
        parsed < 0 ||
        parsed > MAX_PRODUCT_MIN_STOCK
      ) {
        fieldErrors.min_stock_threshold =
          "Minimum stock threshold must be a valid whole number zero or greater.";
      } else {
        minStockThreshold = parsed;
      }
    }
  } else {
    fieldErrors.min_stock_threshold =
      "Minimum stock threshold must be a valid whole number.";
  }

  if (
    Object.keys(fieldErrors).length > 0 ||
    priceNumber === null ||
    priceDecimal === null ||
    minStockThreshold === null
  ) {
    return { valid: false, fieldErrors };
  }

  return {
    valid: true,
    data: {
      code,
      name,
      description,
      selling_price: priceNumber,
      selling_price_decimal: priceDecimal,
      min_stock_threshold: minStockThreshold,
    },
  };
}
