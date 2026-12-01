import { isValidUuid } from "@/lib/validations/ingredients";
import type { DecimalString } from "@/types";

export type StockAdjustmentDirection = "increase" | "decrease";

/**
 * Matches positive finite PostgreSQL numeric(14, 3): up to 11 integer digits,
 * up to 3 fractional digits.
 */
export const POSITIVE_QUANTITY_REGEX = /^\d{1,11}(?:\.\d{1,3})?$/;

/**
 * Matches positive finite PostgreSQL numeric(16, 4): up to 12 integer digits,
 * up to 4 fractional digits.
 */
export const POSITIVE_UNIT_COST_REGEX = /^\d{1,12}(?:\.\d{1,4})?$/;

export const MAX_SUPPLIER_NAME_LENGTH = 120;
export const MAX_ADJUSTMENT_REASON_LENGTH = 120;
export const MAX_STOCK_NOTES_LENGTH = 300;
export const MAX_COMBINED_MOVEMENT_NOTES_LENGTH = 500;

export interface RawStockIntakeInput {
  ingredient_id: unknown;
  quantity: unknown;
  unit_cost: unknown;
  supplier_name?: unknown;
  notes?: unknown;
  idempotency_key: unknown;
}

export interface ValidatedStockIntakeInput {
  ingredient_id: string;
  quantity: number;
  quantity_decimal: DecimalString;
  unit_cost: number;
  unit_cost_decimal: DecimalString;
  supplier_name: string | null;
  notes: string | null;
  idempotency_key: string;
}

export interface StockIntakeFieldErrors {
  ingredient_id?: string;
  quantity?: string;
  unit_cost?: string;
  supplier_name?: string;
  notes?: string;
  idempotency_key?: string;
}

export type StockIntakeValidationResult =
  | { valid: true; data: ValidatedStockIntakeInput }
  | { valid: false; fieldErrors: StockIntakeFieldErrors };

export interface RawStockAdjustmentInput {
  ingredient_id: unknown;
  direction: unknown;
  quantity: unknown;
  reason: unknown;
  notes?: unknown;
  idempotency_key: unknown;
}

export interface ValidatedStockAdjustmentInput {
  ingredient_id: string;
  direction: StockAdjustmentDirection;
  quantity: number;
  quantity_decimal: DecimalString;
  reason: string;
  notes: string | null;
  idempotency_key: string;
}

export interface StockAdjustmentFieldErrors {
  ingredient_id?: string;
  direction?: string;
  quantity?: string;
  reason?: string;
  notes?: string;
  idempotency_key?: string;
}

export type StockAdjustmentValidationResult =
  | { valid: true; data: ValidatedStockAdjustmentInput }
  | { valid: false; fieldErrors: StockAdjustmentFieldErrors };

function parseStrictPositiveDecimal(
  raw: unknown,
  regex: RegExp,
  fieldLabel: string,
  maxDecimals: number
):
  | { ok: true; value: number; decimal: DecimalString }
  | { ok: false; error: string } {
  let rawStr = "";

  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) {
      return {
        ok: false,
        error: `${fieldLabel} must be a finite number greater than zero.`,
      };
    }
    rawStr = String(raw);
  } else if (typeof raw === "string") {
    rawStr = raw.trim();
  } else {
    return { ok: false, error: `${fieldLabel} is required.` };
  }

  if (rawStr.length === 0) {
    return { ok: false, error: `${fieldLabel} is required.` };
  }

  if (!regex.test(rawStr)) {
    return {
      ok: false,
      error: `${fieldLabel} must be a positive number with up to ${maxDecimals} decimal places.`,
    };
  }

  const parsed = Number(rawStr);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { ok: false, error: `${fieldLabel} must be greater than zero.` };
  }

  return { ok: true, value: parsed, decimal: rawStr };
}

export function isValidAdjustmentDirection(
  value: unknown
): value is StockAdjustmentDirection {
  return value === "increase" || value === "decrease";
}

export function validateStockIntakeInput(
  input: RawStockIntakeInput
): StockIntakeValidationResult {
  const fieldErrors: StockIntakeFieldErrors = {};

  const ingredientId = isValidUuid(input.ingredient_id)
    ? input.ingredient_id.trim()
    : null;
  if (!ingredientId) {
    fieldErrors.ingredient_id = "Please select a valid ingredient.";
  }

  const idempotencyKey = isValidUuid(input.idempotency_key)
    ? input.idempotency_key.trim()
    : null;
  if (!idempotencyKey) {
    fieldErrors.idempotency_key =
      "Missing submission token. Please refresh the form and try again.";
  }

  const qtyCheck = parseStrictPositiveDecimal(
    input.quantity,
    POSITIVE_QUANTITY_REGEX,
    "Quantity received",
    3
  );
  if (!qtyCheck.ok) {
    fieldErrors.quantity = qtyCheck.error;
  }

  const costCheck = parseStrictPositiveDecimal(
    input.unit_cost,
    POSITIVE_UNIT_COST_REGEX,
    "Unit cost",
    4
  );
  if (!costCheck.ok) {
    fieldErrors.unit_cost = costCheck.error;
  }

  const supplierRaw =
    typeof input.supplier_name === "string" ? input.supplier_name.trim() : "";
  const supplierName = supplierRaw.length > 0 ? supplierRaw : null;
  if (supplierName && supplierName.length > MAX_SUPPLIER_NAME_LENGTH) {
    fieldErrors.supplier_name = `Supplier name must be ${MAX_SUPPLIER_NAME_LENGTH} characters or fewer.`;
  }

  const notesRaw = typeof input.notes === "string" ? input.notes.trim() : "";
  const notes = notesRaw.length > 0 ? notesRaw : null;
  if (notes && notes.length > MAX_STOCK_NOTES_LENGTH) {
    fieldErrors.notes = `Notes must be ${MAX_STOCK_NOTES_LENGTH} characters or fewer.`;
  }

  const combinedLength =
    (supplierName ? `Supplier: ${supplierName}`.length : 0) +
    (supplierName && notes ? 3 : 0) +
    (notes ? notes.length : 0);
  if (combinedLength > MAX_COMBINED_MOVEMENT_NOTES_LENGTH) {
    fieldErrors.notes = `Combined supplier and notes must be ${MAX_COMBINED_MOVEMENT_NOTES_LENGTH} characters or fewer.`;
  }

  if (
    Object.keys(fieldErrors).length > 0 ||
    !ingredientId ||
    !idempotencyKey ||
    !qtyCheck.ok ||
    !costCheck.ok
  ) {
    return { valid: false, fieldErrors };
  }

  return {
    valid: true,
    data: {
      ingredient_id: ingredientId,
      quantity: qtyCheck.value,
      quantity_decimal: qtyCheck.decimal,
      unit_cost: costCheck.value,
      unit_cost_decimal: costCheck.decimal,
      supplier_name: supplierName,
      notes,
      idempotency_key: idempotencyKey,
    },
  };
}

export function validateStockAdjustmentInput(
  input: RawStockAdjustmentInput
): StockAdjustmentValidationResult {
  const fieldErrors: StockAdjustmentFieldErrors = {};

  const ingredientId = isValidUuid(input.ingredient_id)
    ? input.ingredient_id.trim()
    : null;
  if (!ingredientId) {
    fieldErrors.ingredient_id = "Please select a valid ingredient.";
  }

  const idempotencyKey = isValidUuid(input.idempotency_key)
    ? input.idempotency_key.trim()
    : null;
  if (!idempotencyKey) {
    fieldErrors.idempotency_key =
      "Missing submission token. Please refresh the form and try again.";
  }

  const normalizedDirection =
    typeof input.direction === "string"
      ? input.direction.trim().toLowerCase()
      : "";
  const direction = isValidAdjustmentDirection(normalizedDirection)
    ? normalizedDirection
    : null;
  if (!direction) {
    fieldErrors.direction =
      "Adjustment type must be either Increase stock or Decrease stock.";
  }

  const qtyCheck = parseStrictPositiveDecimal(
    input.quantity,
    POSITIVE_QUANTITY_REGEX,
    "Adjustment quantity",
    3
  );
  if (!qtyCheck.ok) {
    fieldErrors.quantity = qtyCheck.error;
  }

  const reasonRaw = typeof input.reason === "string" ? input.reason.trim() : "";
  if (reasonRaw.length === 0) {
    fieldErrors.reason = "A reason for the adjustment is required.";
  } else if (reasonRaw.length > MAX_ADJUSTMENT_REASON_LENGTH) {
    fieldErrors.reason = `Reason must be ${MAX_ADJUSTMENT_REASON_LENGTH} characters or fewer.`;
  }

  const notesRaw = typeof input.notes === "string" ? input.notes.trim() : "";
  const notes = notesRaw.length > 0 ? notesRaw : null;
  if (notes && notes.length > MAX_STOCK_NOTES_LENGTH) {
    fieldErrors.notes = `Additional notes must be ${MAX_STOCK_NOTES_LENGTH} characters or fewer.`;
  }

  const combinedLength =
    `Reason: ${reasonRaw}`.length + (notes ? 3 + notes.length : 0);
  if (combinedLength > MAX_COMBINED_MOVEMENT_NOTES_LENGTH) {
    fieldErrors.notes = `Combined reason and notes must be ${MAX_COMBINED_MOVEMENT_NOTES_LENGTH} characters or fewer.`;
  }

  if (
    Object.keys(fieldErrors).length > 0 ||
    !ingredientId ||
    !idempotencyKey ||
    !direction ||
    !qtyCheck.ok
  ) {
    return { valid: false, fieldErrors };
  }

  return {
    valid: true,
    data: {
      ingredient_id: ingredientId,
      direction,
      quantity: qtyCheck.value,
      quantity_decimal: qtyCheck.decimal,
      reason: reasonRaw,
      notes,
      idempotency_key: idempotencyKey,
    },
  };
}

/**
 * Display-only preview of intake total cost (authoritative total is always
 * calculated in PostgreSQL NUMERIC inside `record_ingredient_stock_intake`).
 */
export function computePreviewIntakeTotal(
  quantityStr: string,
  unitCostStr: string
): number | null {
  if (
    !POSITIVE_QUANTITY_REGEX.test(quantityStr.trim()) ||
    !POSITIVE_UNIT_COST_REGEX.test(unitCostStr.trim())
  ) {
    return null;
  }
  const qty = Number(quantityStr.trim());
  const cost = Number(unitCostStr.trim());
  if (!Number.isFinite(qty) || !Number.isFinite(cost) || qty <= 0 || cost <= 0) {
    return null;
  }
  const total = Math.round(qty * cost * 100) / 100;
  return Number.isFinite(total) ? total : null;
}

/**
 * Display-only preview of resulting stock quantity after an adjustment.
 * Returns null if inputs are not valid positive numbers.
 */
export function computePreviewAdjustedQuantity(
  currentQuantityStr: string,
  direction: StockAdjustmentDirection,
  deltaStr: string
): { resultingQuantity: number; wouldGoNegative: boolean } | null {
  const current = Number(currentQuantityStr);
  if (!Number.isFinite(current) || current < 0) return null;

  const trimmed = deltaStr.trim();
  if (!POSITIVE_QUANTITY_REGEX.test(trimmed)) return null;

  const delta = Number(trimmed);
  if (!Number.isFinite(delta) || delta <= 0) return null;

  // Use integer milli-units (scale 1000) to avoid display rounding artifacts
  const currentMilli = Math.round(current * 1000);
  const deltaMilli = Math.round(delta * 1000);
  const nextMilli =
    direction === "increase"
      ? currentMilli + deltaMilli
      : currentMilli - deltaMilli;

  return {
    resultingQuantity: nextMilli / 1000,
    wouldGoNegative: nextMilli < 0,
  };
}
