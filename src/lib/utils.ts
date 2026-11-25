/**
 * StockWise — Shared Utility Functions
 */

import type { DecimalValue } from "@/types";

/**
 * Conditionally join class names (lightweight clsx alternative).
 */
export function cn(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(" ");
}

export interface CurrencyFormatOptions {
  locale?: string;
  currency?: string;
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
}

/**
 * Format a decimal value for display only.
 * Accepts PostgreSQL NUMERIC strings or numbers without performing arithmetic.
 */
export function formatCurrency(
  value: DecimalValue,
  options: CurrencyFormatOptions = {}
): string {
  const numericValue = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(numericValue)) {
    return "—";
  }

  const {
    locale = "en-US",
    currency = "USD",
    minimumFractionDigits = 2,
    maximumFractionDigits = 2,
  } = options;

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits,
    maximumFractionDigits,
  }).format(numericValue);
}

/**
 * Format a date string to a human-readable local date.
 */
export function formatDate(dateString: string, locale = "en-US"): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(dateString));
}

/**
 * Format a date string to include time.
 */
export function formatDateTime(dateString: string, locale = "en-US"): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(dateString));
}

/**
 * Truncate a string to a maximum length with ellipsis.
 * Handles edge cases where maxLength <= 3 safely.
 */
export function truncate(str: string, maxLength: number): string {
  if (maxLength <= 0) return "";
  if (str.length <= maxLength) return str;
  if (maxLength <= 3) return str.slice(0, maxLength);
  return str.slice(0, maxLength - 3) + "...";
}

/**
 * Determine display stock status from quantity on hand and reorder threshold.
 * Accepts string | number for PostgreSQL NUMERIC compatibility.
 */
export function getStockStatus(
  quantityOnHand: DecimalValue,
  reorderThreshold: DecimalValue
): "critical" | "low" | "normal" {
  const qty = typeof quantityOnHand === "string" ? Number(quantityOnHand) : quantityOnHand;
  const threshold =
    typeof reorderThreshold === "string" ? Number(reorderThreshold) : reorderThreshold;

  if (!Number.isFinite(qty) || qty <= 0) return "critical";
  if (Number.isFinite(threshold) && qty <= threshold) return "low";
  return "normal";
}
