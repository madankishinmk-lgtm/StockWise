import { isValidUuid } from "@/lib/validations/ingredients";
import type { IngredientMovementType } from "@/types";

export const INGREDIENT_MOVEMENT_TYPES: readonly IngredientMovementType[] = [
  "stock_in",
  "adjustment_in",
  "adjustment_out",
  "production_consumption",
] as const;

export const MOVEMENT_TYPE_META: Record<
  IngredientMovementType,
  {
    label: string;
    shortLabel: string;
    direction: "in" | "out";
    badgeVariant: "success" | "danger" | "amber";
  }
> = {
  stock_in: {
    label: "Stock Intake",
    shortLabel: "Intake",
    direction: "in",
    badgeVariant: "success",
  },
  adjustment_in: {
    label: "Manual Adjustment (Increase)",
    shortLabel: "Adjust (+)",
    direction: "in",
    badgeVariant: "success",
  },
  adjustment_out: {
    label: "Manual Adjustment (Decrease)",
    shortLabel: "Adjust (−)",
    direction: "out",
    badgeVariant: "danger",
  },
  production_consumption: {
    label: "Production Consumption",
    shortLabel: "Production",
    direction: "out",
    badgeVariant: "amber",
  },
};

export const REFERENCE_TYPE_LABELS: Record<string, string> = {
  stock_intake: "Stock Intake",
  manual_adjustment: "Manual Adjustment",
  production_batch: "Production Batch",
};

export const DEFAULT_MOVEMENT_PAGE_SIZE = 20;
export const MAX_MOVEMENT_PAGE_SIZE = 50;
export const MAX_SEARCH_QUERY_LENGTH = 100;

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface RawMovementHistoryFilters {
  q?: string | string[] | null;
  ingredient?: string | string[] | null;
  type?: string | string[] | null;
  from?: string | string[] | null;
  to?: string | string[] | null;
  page?: string | string[] | number | null;
  pageSize?: string | string[] | number | null;
}

export interface ValidatedMovementHistoryFilters {
  q: string;
  ingredientId: string | null;
  movementType: IngredientMovementType | null;
  dateFrom: string | null;
  dateTo: string | null;
  page: number;
  pageSize: number;
}

export type MovementFilterValidationResult =
  | { valid: true; filters: ValidatedMovementHistoryFilters }
  | { valid: false; error: string };

export interface ParsedMovementNotes {
  supplier: string | null;
  reason: string | null;
  notes: string | null;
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

export function isValidMovementType(
  value: unknown
): value is IngredientMovementType {
  return (
    typeof value === "string" &&
    (INGREDIENT_MOVEMENT_TYPES as readonly string[]).includes(value)
  );
}

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) return false;
  const [yearStr, monthStr, dayStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Parses and validates search, filter, and pagination parameters for the
 * Ingredient Movement History query. Enforces bounded page sizes and valid
 * date ranges so queries remain safe and predictable.
 */
export function validateMovementHistoryFilters(
  raw: RawMovementHistoryFilters
): MovementFilterValidationResult {
  const q = firstParam(raw.q).trim();
  if (q.length > MAX_SEARCH_QUERY_LENGTH) {
    return {
      valid: false,
      error: `Search query must be ${MAX_SEARCH_QUERY_LENGTH} characters or fewer.`,
    };
  }

  const rawIngredient = firstParam(raw.ingredient).trim();
  let ingredientId: string | null = null;
  if (rawIngredient.length > 0) {
    if (!isValidUuid(rawIngredient)) {
      return {
        valid: false,
        error: "Invalid ingredient filter identifier.",
      };
    }
    ingredientId = rawIngredient;
  }

  const rawType = firstParam(raw.type).trim();
  let movementType: IngredientMovementType | null = null;
  if (rawType.length > 0 && rawType !== "all") {
    if (!isValidMovementType(rawType)) {
      return {
        valid: false,
        error: "Invalid movement type filter.",
      };
    }
    movementType = rawType;
  }

  const rawFrom = firstParam(raw.from).trim();
  let dateFrom: string | null = null;
  if (rawFrom.length > 0) {
    if (!isValidIsoDate(rawFrom)) {
      return {
        valid: false,
        error: "Start date must be a valid date (YYYY-MM-DD).",
      };
    }
    dateFrom = rawFrom;
  }

  const rawTo = firstParam(raw.to).trim();
  let dateTo: string | null = null;
  if (rawTo.length > 0) {
    if (!isValidIsoDate(rawTo)) {
      return {
        valid: false,
        error: "End date must be a valid date (YYYY-MM-DD).",
      };
    }
    dateTo = rawTo;
  }

  if (dateFrom && dateTo && dateFrom > dateTo) {
    return {
      valid: false,
      error: "Start date cannot be after end date.",
    };
  }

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
  let pageSize = DEFAULT_MOVEMENT_PAGE_SIZE;
  if (rawPageSize.length > 0) {
    if (!/^\d+$/.test(rawPageSize)) {
      return { valid: false, error: "Page size must be a positive integer." };
    }
    const parsedSize = Number.parseInt(rawPageSize, 10);
    if (
      !Number.isSafeInteger(parsedSize) ||
      parsedSize < 1 ||
      parsedSize > MAX_MOVEMENT_PAGE_SIZE
    ) {
      return {
        valid: false,
        error: `Page size must be between 1 and ${MAX_MOVEMENT_PAGE_SIZE}.`,
      };
    }
    pageSize = parsedSize;
  }

  return {
    valid: true,
    filters: {
      q,
      ingredientId,
      movementType,
      dateFrom,
      dateTo,
      page,
      pageSize,
    },
  };
}

/**
 * Extracts structured `Supplier:` or `Reason:` metadata stored by Phase 3B
 * PostgreSQL RPCs in `ingredient_movements.notes` without inventing values.
 */
export function parseMovementNotes(
  movementType: IngredientMovementType,
  rawNotes: string | null
): ParsedMovementNotes {
  if (!rawNotes || rawNotes.trim().length === 0) {
    return { supplier: null, reason: null, notes: null };
  }

  const trimmed = rawNotes.trim();

  if (movementType === "stock_in" && trimmed.startsWith("Supplier: ")) {
    const rest = trimmed.slice("Supplier: ".length);
    const sepIndex = rest.indexOf(" | ");
    if (sepIndex >= 0) {
      const supplier = rest.slice(0, sepIndex).trim();
      const note = rest.slice(sepIndex + 3).trim();
      return {
        supplier: supplier.length > 0 ? supplier : null,
        reason: null,
        notes: note.length > 0 ? note : null,
      };
    }
    return {
      supplier: rest.trim().length > 0 ? rest.trim() : null,
      reason: null,
      notes: null,
    };
  }

  if (
    (movementType === "adjustment_in" || movementType === "adjustment_out") &&
    trimmed.startsWith("Reason: ")
  ) {
    const rest = trimmed.slice("Reason: ".length);
    const sepIndex = rest.indexOf(" | ");
    if (sepIndex >= 0) {
      const reason = rest.slice(0, sepIndex).trim();
      const note = rest.slice(sepIndex + 3).trim();
      return {
        supplier: null,
        reason: reason.length > 0 ? reason : null,
        notes: note.length > 0 ? note : null,
      };
    }
    return {
      supplier: null,
      reason: rest.trim().length > 0 ? rest.trim() : null,
      notes: null,
    };
  }

  return { supplier: null, reason: null, notes: trimmed };
}
