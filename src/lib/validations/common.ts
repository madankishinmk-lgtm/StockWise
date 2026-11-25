/**
 * StockWise — Shared Validation Primitives (Phase 2+)
 *
 * Pure, dependency-free validation helpers that will back form and
 * server-side input validation in Phase 2+.
 */

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Ensures a string contains non-whitespace content.
 */
export function validateNonEmptyString(
  value: string,
  fieldLabel: string
): ValidationResult {
  if (value.trim().length === 0) {
    return { valid: false, error: `${fieldLabel} is required.` };
  }
  return { valid: true };
}

/**
 * Ensures a numeric value is finite and greater than or equal to zero
 * (aligns with the non-negative stock business rule).
 */
export function validateNonNegativeNumber(
  value: number,
  fieldLabel: string
): ValidationResult {
  if (!Number.isFinite(value) || value < 0) {
    return { valid: false, error: `${fieldLabel} must be zero or greater.` };
  }
  return { valid: true };
}

/**
 * Ensures a numeric value is finite and strictly greater than zero.
 */
export function validatePositiveNumber(
  value: number,
  fieldLabel: string
): ValidationResult {
  if (!Number.isFinite(value) || value <= 0) {
    return { valid: false, error: `${fieldLabel} must be greater than zero.` };
  }
  return { valid: true };
}
