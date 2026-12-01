import { isValidUuid } from "@/lib/validations/ingredients";
import type { BaseUnit, DecimalString } from "@/types";

export const BATCH_COUNT_REGEX = /^\d{1,9}$/;
export const MAX_BATCH_COUNT = 2_147_483_647;
export const MIN_IDEMPOTENCY_KEY_LENGTH = 8;
export const MAX_IDEMPOTENCY_KEY_LENGTH = 128;
export const MAX_PRODUCTION_NOTES_LENGTH = 500;

export const DEFAULT_PRODUCTION_PAGE_SIZE = 20;
export const MAX_PRODUCTION_PAGE_SIZE = 50;

export interface RawProductionInput {
  product_id: unknown;
  batch_count: unknown;
  idempotency_key: unknown;
  notes?: unknown;
}

export interface ValidatedProductionInput {
  product_id: string;
  batch_count: number;
  idempotency_key: string;
  notes: string | null;
}

export interface ProductionFieldErrors {
  product_id?: string;
  batch_count?: string;
  idempotency_key?: string;
  notes?: string;
}

export type ProductionValidationResult =
  | { valid: true; data: ValidatedProductionInput }
  | { valid: false; fieldErrors: ProductionFieldErrors };

export interface RawProductionHistoryFilters {
  page?: string | string[] | number | null;
  pageSize?: string | string[] | number | null;
}

export interface ValidatedProductionHistoryFilters {
  page: number;
  pageSize: number;
}

export type ProductionHistoryFilterResult =
  | { valid: true; filters: ValidatedProductionHistoryFilters }
  | { valid: false; error: string };

export interface ProductionPreviewIngredientInput {
  ingredient_id: string;
  ingredient_code: string;
  ingredient_name: string;
  base_unit: BaseUnit;
  quantity_per_batch: DecimalString;
  available_stock: DecimalString;
}

export interface ProductionPreviewIngredientRow
  extends ProductionPreviewIngredientInput {
  total_required: number;
  remaining_stock: number;
  sufficient: boolean;
}

export interface ProductionPreviewSummary {
  batch_count: number;
  quantity_produced: number;
  rows: ProductionPreviewIngredientRow[];
  has_insufficient_stock: boolean;
}

export { isValidUuid };

/**
 * Validates production batch recording inputs against `confirm_production`
 * and `public.production_batches` constraints.
 */
export function validateProductionInput(
  input: RawProductionInput
): ProductionValidationResult {
  const fieldErrors: ProductionFieldErrors = {};

  // 1. Product ID
  const productId = isValidUuid(input.product_id)
    ? input.product_id.trim()
    : null;
  if (!productId) {
    fieldErrors.product_id = "Please select a valid finished product.";
  }

  // 2. Batch count (strictly positive integer)
  let batchCount: number | null = null;
  if (typeof input.batch_count === "number") {
    if (
      !Number.isInteger(input.batch_count) ||
      input.batch_count <= 0 ||
      input.batch_count > MAX_BATCH_COUNT
    ) {
      fieldErrors.batch_count =
        "Batch count must be a whole number greater than zero.";
    } else {
      batchCount = input.batch_count;
    }
  } else if (typeof input.batch_count === "string") {
    const rawBatch = input.batch_count.trim();
    if (rawBatch.length === 0) {
      fieldErrors.batch_count = "Batch count is required.";
    } else if (!BATCH_COUNT_REGEX.test(rawBatch)) {
      fieldErrors.batch_count =
        "Batch count must be a whole number greater than zero.";
    } else {
      const parsed = Number.parseInt(rawBatch, 10);
      if (
        !Number.isSafeInteger(parsed) ||
        parsed <= 0 ||
        parsed > MAX_BATCH_COUNT
      ) {
        fieldErrors.batch_count =
          "Batch count must be a whole number greater than zero.";
      } else {
        batchCount = parsed;
      }
    }
  } else {
    fieldErrors.batch_count = "Batch count is required.";
  }

  // 3. Idempotency key (8..128 non-blank chars)
  const rawKey =
    typeof input.idempotency_key === "string"
      ? input.idempotency_key.trim()
      : "";
  if (
    rawKey.length < MIN_IDEMPOTENCY_KEY_LENGTH ||
    rawKey.length > MAX_IDEMPOTENCY_KEY_LENGTH
  ) {
    fieldErrors.idempotency_key =
      "Missing or invalid submission token. Please reopen the form and try again.";
  }

  // 4. Optional notes (<= 500 chars)
  let notes: string | null = null;
  if (input.notes !== undefined && input.notes !== null) {
    if (typeof input.notes !== "string") {
      fieldErrors.notes = "Notes must be text.";
    } else {
      const trimmed = input.notes.trim();
      if (trimmed.length > MAX_PRODUCTION_NOTES_LENGTH) {
        fieldErrors.notes = `Notes must be ${MAX_PRODUCTION_NOTES_LENGTH} characters or fewer.`;
      } else if (trimmed.length > 0) {
        notes = trimmed;
      }
    }
  }

  if (
    Object.keys(fieldErrors).length > 0 ||
    !productId ||
    batchCount === null
  ) {
    return { valid: false, fieldErrors };
  }

  return {
    valid: true,
    data: {
      product_id: productId,
      batch_count: batchCount,
      idempotency_key: rawKey,
      notes,
    },
  };
}

function firstParam(
  value: string | string[] | number | null | undefined
): string {
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (Array.isArray(value)) {
    return typeof value[0] === "string" ? value[0] : "";
  }
  return typeof value === "string" ? value : "";
}

export function validateProductionHistoryFilters(
  raw: RawProductionHistoryFilters = {}
): ProductionHistoryFilterResult {
  const rawPage = firstParam(raw.page).trim();
  let page = 1;
  if (rawPage.length > 0) {
    if (!/^\d+$/.test(rawPage)) {
      return { valid: false, error: "Page number must be a positive integer." };
    }
    const parsedPage = Number.parseInt(rawPage, 10);
    if (!Number.isSafeInteger(parsedPage) || parsedPage < 1) {
      return { valid: false, error: "Page number must be 1 or greater." };
    }
    page = parsedPage;
  }

  const rawPageSize = firstParam(raw.pageSize).trim();
  let pageSize = DEFAULT_PRODUCTION_PAGE_SIZE;
  if (rawPageSize.length > 0) {
    if (!/^\d+$/.test(rawPageSize)) {
      return { valid: false, error: "Page size must be a positive integer." };
    }
    const parsedSize = Number.parseInt(rawPageSize, 10);
    if (
      !Number.isSafeInteger(parsedSize) ||
      parsedSize < 1 ||
      parsedSize > MAX_PRODUCTION_PAGE_SIZE
    ) {
      return {
        valid: false,
        error: `Page size must be between 1 and ${MAX_PRODUCTION_PAGE_SIZE}.`,
      };
    }
    pageSize = parsedSize;
  }

  return { valid: true, filters: { page, pageSize } };
}

/**
 * Advisory client-side preview of scaled production quantities and ingredient
 * stock availability. Uses integer milli-units (scale 1000) to avoid display
 * floating-point artifacts. Authoritative validation and locking run in PostgreSQL.
 */
export function computeProductionPreview(
  batchCountRaw: string,
  batchOutputQuantity: number,
  ingredients: readonly ProductionPreviewIngredientInput[]
): ProductionPreviewSummary | null {
  const trimmed = batchCountRaw.trim();
  if (!BATCH_COUNT_REGEX.test(trimmed)) return null;

  const batchCount = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(batchCount) || batchCount <= 0) return null;

  const quantityProduced = batchCount * batchOutputQuantity;
  if (!Number.isSafeInteger(quantityProduced) || quantityProduced <= 0) {
    return null;
  }

  let hasInsufficientStock = false;

  const rows: ProductionPreviewIngredientRow[] = ingredients.map((ing) => {
    const perBatch = Number(ing.quantity_per_batch);
    const available = Number(ing.available_stock);
    const perBatchMilli = Number.isFinite(perBatch)
      ? Math.round(perBatch * 1000)
      : 0;
    const availableMilli = Number.isFinite(available)
      ? Math.round(available * 1000)
      : 0;

    const totalRequiredMilli = perBatchMilli * batchCount;
    const remainingMilli = availableMilli - totalRequiredMilli;
    const sufficient = remainingMilli >= 0;

    if (!sufficient) {
      hasInsufficientStock = true;
    }

    return {
      ...ing,
      total_required: totalRequiredMilli / 1000,
      remaining_stock: remainingMilli / 1000,
      sufficient,
    };
  });

  return {
    batch_count: batchCount,
    quantity_produced: quantityProduced,
    rows,
    has_insufficient_stock: hasInsufficientStock,
  };
}
