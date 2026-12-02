import {
  REPORT_TIMEZONE,
  validateReportDateRange,
  type ReportGranularity,
} from "@/lib/validations/reports";

export type ReportDatePresetKey =
  | "today"
  | "yesterday"
  | "last_7_days"
  | "last_30_days"
  | "this_month"
  | "last_month"
  | "custom";

export interface ReportDateRange {
  startDate: string;
  endDate: string;
}

export interface ReportPresetOption {
  key: Exclude<ReportDatePresetKey, "custom">;
  label: string;
}

export const REPORT_DATE_PRESETS: readonly ReportPresetOption[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last_7_days", label: "Last 7 days" },
  { key: "last_30_days", label: "Last 30 days" },
  { key: "this_month", label: "This month" },
  { key: "last_month", label: "Last month" },
] as const;

const MS_PER_DAY = 86_400_000;

/**
 * Returns today's calendar date (YYYY-MM-DD) in canonical Asia/Jakarta (WIB)
 * without converting through local server or browser timezones.
 */
export function getJakartaTodayIsoDate(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: REPORT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(now);
}

/**
 * Shifts a calendar date (YYYY-MM-DD) by a signed number of days using pure
 * UTC calendar arithmetic (no DST or timezone shift).
 */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d) + deltaDays * MS_PER_DAY);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Computes an inclusive Asia/Jakarta calendar-date range for a named preset.
 */
export function getPresetDateRange(
  preset: Exclude<ReportDatePresetKey, "custom">,
  todayIso: string = getJakartaTodayIsoDate()
): ReportDateRange {
  const [year, month] = todayIso.split("-").map(Number);

  switch (preset) {
    case "today":
      return { startDate: todayIso, endDate: todayIso };
    case "yesterday": {
      const yest = shiftIsoDate(todayIso, -1);
      return { startDate: yest, endDate: yest };
    }
    case "last_7_days":
      return { startDate: shiftIsoDate(todayIso, -6), endDate: todayIso };
    case "last_30_days":
      return { startDate: shiftIsoDate(todayIso, -29), endDate: todayIso };
    case "this_month": {
      const monthStr = String(month).padStart(2, "0");
      return { startDate: `${year}-${monthStr}-01`, endDate: todayIso };
    }
    case "last_month": {
      const firstOfThisMonth = new Date(Date.UTC(year, month - 1, 1));
      const lastOfPrevMonth = new Date(firstOfThisMonth.getTime() - MS_PER_DAY);
      const prevYear = lastOfPrevMonth.getUTCFullYear();
      const prevMonth = String(lastOfPrevMonth.getUTCMonth() + 1).padStart(
        2,
        "0"
      );
      const prevLastDay = String(lastOfPrevMonth.getUTCDate()).padStart(2, "0");
      return {
        startDate: `${prevYear}-${prevMonth}-01`,
        endDate: `${prevYear}-${prevMonth}-${prevLastDay}`,
      };
    }
  }
}

/**
 * Detects whether a given date range matches one of the standard presets.
 */
export function detectDatePreset(
  range: ReportDateRange,
  todayIso: string = getJakartaTodayIsoDate()
): ReportDatePresetKey {
  for (const preset of REPORT_DATE_PRESETS) {
    const candidate = getPresetDateRange(preset.key, todayIso);
    if (
      candidate.startDate === range.startDate &&
      candidate.endDate === range.endDate
    ) {
      return preset.key;
    }
  }
  return "custom";
}

/**
 * Resolves URL `from`/`to` params safely, falling back to Last 30 days in WIB
 * if omitted or invalid (returning an error note only when the user supplied
 * invalid values).
 */
export function resolveReportDateRange(
  rawFrom: string | string[] | undefined,
  rawTo: string | string[] | undefined,
  todayIso: string = getJakartaTodayIsoDate()
): { range: ReportDateRange; paramError: string | null } {
  const fromStr = Array.isArray(rawFrom) ? rawFrom[0] : rawFrom;
  const toStr = Array.isArray(rawTo) ? rawTo[0] : rawTo;

  if (!fromStr && !toStr) {
    return {
      range: getPresetDateRange("last_30_days", todayIso),
      paramError: null,
    };
  }

  const validated = validateReportDateRange({
    startDate: fromStr,
    endDate: toStr,
  });

  if (!validated.valid) {
    return {
      range: getPresetDateRange("last_30_days", todayIso),
      paramError: validated.error,
    };
  }

  return {
    range: validated.data,
    paramError: null,
  };
}

/**
 * Formats an ISO calendar date (`YYYY-MM-DD`) cleanly for display without
 * shifting across timezones.
 */
export function formatCalendarDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const utcDate = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(utcDate);
}

/**
 * Formats a trend bucket date for compact chart X-axis labels.
 */
export function formatBucketLabel(
  isoDate: string,
  granularity: ReportGranularity
): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const utcDate = new Date(Date.UTC(y, m - 1, d));

  if (granularity === "month") {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "UTC",
      month: "short",
      year: "numeric",
    }).format(utcDate);
  }

  const short = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
  }).format(utcDate);

  return granularity === "week" ? `Wk ${short}` : short;
}
