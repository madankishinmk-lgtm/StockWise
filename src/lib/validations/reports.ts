import { isValidIsoDate } from "@/lib/validations/movements";

export const REPORT_TIMEZONE = "Asia/Jakarta" as const;
export const MAX_REPORT_RANGE_DAYS = 366;

export const REPORT_GRANULARITIES = ["day", "week", "month"] as const;
export type ReportGranularity = (typeof REPORT_GRANULARITIES)[number];

export interface RawDateRangeReportRequest {
  startDate?: unknown;
  endDate?: unknown;
}

export interface ValidatedDateRangeReportRequest {
  startDate: string;
  endDate: string;
}

export interface RawTrendReportRequest extends RawDateRangeReportRequest {
  granularity?: unknown;
}

export interface ValidatedTrendReportRequest
  extends ValidatedDateRangeReportRequest {
  granularity: ReportGranularity;
}

export type RawInventorySummaryRequest = Record<string, never> | undefined;
export type ValidatedInventorySummaryRequest = Record<string, never>;

export interface ReportFieldErrors {
  startDate?: string;
  endDate?: string;
  granularity?: string;
}

export type ReportValidationResult<T> =
  | { valid: true; data: T }
  | { valid: false; error: string; fieldErrors: ReportFieldErrors };

const MS_PER_DAY = 86_400_000;

function toUtcDayIndex(isoDate: string): number {
  const [yearStr, monthStr, dayStr] = isoDate.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

export function isValidReportGranularity(
  value: unknown
): value is ReportGranularity {
  return (
    typeof value === "string" &&
    (REPORT_GRANULARITIES as readonly string[]).includes(value)
  );
}

/**
 * Validates an inclusive YYYY-MM-DD date range for PostgreSQL reporting RPCs.
 * Keeps date strings as calendar dates (never converts to UTC timestamps) so
 * PostgreSQL applies canonical Asia/Jakarta (WIB) half-open boundaries.
 */
export function validateReportDateRange(
  raw: RawDateRangeReportRequest | null | undefined
): ReportValidationResult<ValidatedDateRangeReportRequest> {
  if (!raw || typeof raw !== "object") {
    return {
      valid: false,
      error: "Start date and end date are required.",
      fieldErrors: {
        startDate: "Start date is required.",
        endDate: "End date is required.",
      },
    };
  }

  const fieldErrors: ReportFieldErrors = {};

  const rawStart = typeof raw.startDate === "string" ? raw.startDate.trim() : "";
  const rawEnd = typeof raw.endDate === "string" ? raw.endDate.trim() : "";

  if (!rawStart) {
    fieldErrors.startDate = "Start date is required.";
  } else if (!isValidIsoDate(rawStart)) {
    fieldErrors.startDate = "Start date must be a valid calendar date (YYYY-MM-DD).";
  }

  if (!rawEnd) {
    fieldErrors.endDate = "End date is required.";
  } else if (!isValidIsoDate(rawEnd)) {
    fieldErrors.endDate = "End date must be a valid calendar date (YYYY-MM-DD).";
  }

  if (fieldErrors.startDate || fieldErrors.endDate) {
    return {
      valid: false,
      error: fieldErrors.startDate ?? fieldErrors.endDate ?? "Invalid date range.",
      fieldErrors,
    };
  }

  if (rawStart > rawEnd) {
    return {
      valid: false,
      error: "Start date cannot be later than end date.",
      fieldErrors: {
        startDate: "Start date cannot be later than end date.",
      },
    };
  }

  const inclusiveDays = toUtcDayIndex(rawEnd) - toUtcDayIndex(rawStart) + 1;
  if (inclusiveDays > MAX_REPORT_RANGE_DAYS) {
    return {
      valid: false,
      error: `Date range cannot exceed ${MAX_REPORT_RANGE_DAYS} inclusive days.`,
      fieldErrors: {
        endDate: `Date range cannot exceed ${MAX_REPORT_RANGE_DAYS} inclusive days.`,
      },
    };
  }

  return {
    valid: true,
    data: {
      startDate: rawStart,
      endDate: rawEnd,
    },
  };
}

/**
 * Validates a date-bounded trend request with optional granularity.
 * Defaults to `"day"` ONLY when granularity is omitted (`undefined`).
 * Any provided invalid value (including empty string or unknown string) is rejected.
 */
export function validateReportTrendRequest(
  raw: RawTrendReportRequest | null | undefined
): ReportValidationResult<ValidatedTrendReportRequest> {
  const dateResult = validateReportDateRange(raw);
  if (!dateResult.valid) {
    return dateResult;
  }

  const rawGranularity = raw?.granularity;
  if (rawGranularity === undefined) {
    return {
      valid: true,
      data: {
        ...dateResult.data,
        granularity: "day",
      },
    };
  }

  if (typeof rawGranularity !== "string") {
    return {
      valid: false,
      error: "Granularity must be one of: day, week, month.",
      fieldErrors: {
        granularity: "Granularity must be one of: day, week, month.",
      },
    };
  }

  const normalized = rawGranularity.trim().toLowerCase();
  if (!isValidReportGranularity(normalized)) {
    return {
      valid: false,
      error: `Unsupported granularity "${rawGranularity}". Allowed values: day, week, month.`,
      fieldErrors: {
        granularity: "Granularity must be one of: day, week, month.",
      },
    };
  }

  return {
    valid: true,
    data: {
      ...dateResult.data,
      granularity: normalized,
    },
  };
}

// ─────────────────────────────────────────────
// Per-Report Reusable Request Validators (All 8 RPCs)
// ─────────────────────────────────────────────

export const validateSalesSummaryRequest = validateReportDateRange;
export const validateSalesTrendRequest = validateReportTrendRequest;
export const validateProductSalesRequest = validateReportDateRange;
export const validateIngredientMovementSummaryRequest = validateReportDateRange;
export const validateProductionSummaryRequest = validateReportDateRange;
export const validateProductionTrendRequest = validateReportTrendRequest;
export const validateProductionConsumptionRequest = validateReportDateRange;

/**
 * Inventory summary is a point-in-time snapshot and requires no date range.
 */
export function validateInventorySummaryRequest(
  raw?: unknown
): ReportValidationResult<ValidatedInventorySummaryRequest> {
  if (raw !== undefined && (typeof raw !== "object" || raw === null || Array.isArray(raw))) {
    return {
      valid: false,
      error: "Inventory summary does not accept invalid request parameters.",
      fieldErrors: {},
    };
  }

  return {
    valid: true,
    data: {},
  };
}
