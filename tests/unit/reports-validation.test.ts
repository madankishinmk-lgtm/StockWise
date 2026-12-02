import { describe, expect, it } from "vitest";
import {
  MAX_REPORT_RANGE_DAYS,
  validateIngredientMovementSummaryRequest,
  validateInventorySummaryRequest,
  validateProductSalesRequest,
  validateProductionConsumptionRequest,
  validateProductionSummaryRequest,
  validateProductionTrendRequest,
  validateReportDateRange,
  validateReportTrendRequest,
  validateSalesSummaryRequest,
  validateSalesTrendRequest,
} from "@/lib/validations/reports";

describe("Reporting Validation — Date Ranges", () => {
  it("accepts valid multi-day date ranges and trims whitespace without altering date format", () => {
    const res = validateReportDateRange({
      startDate: " 2025-07-01 ",
      endDate: " 2025-07-31 ",
    });

    expect(res).toEqual({
      valid: true,
      data: { startDate: "2025-07-01", endDate: "2025-07-31" },
    });
  });

  it("accepts same-day ranges (1 inclusive day)", () => {
    const res = validateSalesSummaryRequest({
      startDate: "2025-07-15",
      endDate: "2025-07-15",
    });

    expect(res).toEqual({
      valid: true,
      data: { startDate: "2025-07-15", endDate: "2025-07-15" },
    });
  });

  it("accepts exactly 366 inclusive days and rejects 367 inclusive days", () => {
    const exactBoundary = validateReportDateRange({
      startDate: "2025-01-01",
      endDate: "2026-01-01",
    });
    expect(exactBoundary.valid).toBe(true);

    const leapYearExact = validateReportDateRange({
      startDate: "2024-01-01",
      endDate: "2024-12-31",
    });
    expect(leapYearExact.valid).toBe(true);

    const exceeded = validateReportDateRange({
      startDate: "2025-01-01",
      endDate: "2026-01-02",
    });
    expect(exceeded.valid).toBe(false);
    if (!exceeded.valid) {
      expect(exceeded.error).toContain(String(MAX_REPORT_RANGE_DAYS));
      expect(exceeded.fieldErrors.endDate).toBeDefined();
    }
  });

  it("rejects startDate later than endDate", () => {
    const res = validateProductSalesRequest({
      startDate: "2025-08-10",
      endDate: "2025-08-01",
    });

    expect(res.valid).toBe(false);
    if (!res.valid) {
      expect(res.error).toMatch(/cannot be later/i);
      expect(res.fieldErrors.startDate).toBeDefined();
    }
  });

  it("rejects missing dates and null/undefined request objects", () => {
    expect(validateReportDateRange(undefined).valid).toBe(false);
    expect(validateReportDateRange(null).valid).toBe(false);
    expect(validateReportDateRange({}).valid).toBe(false);
    expect(
      validateIngredientMovementSummaryRequest({ startDate: "2025-07-01" }).valid
    ).toBe(false);
    expect(
      validateProductionSummaryRequest({ endDate: "2025-07-01" }).valid
    ).toBe(false);
  });

  it("rejects invalid calendar dates and non-YYYY-MM-DD formats without silent correction", () => {
    const invalidDates = [
      "2025-02-29", // non-leap year
      "2025-04-31", // April has 30 days
      "2025-13-01", // invalid month
      "2025/07/01", // wrong delimiter
      "2025-07-01T00:00:00Z", // timestamp instead of calendar date
      "not-a-date",
    ];

    for (const bad of invalidDates) {
      const res = validateProductionConsumptionRequest({
        startDate: bad,
        endDate: "2025-07-31",
      });
      expect(res.valid).toBe(false);
    }
  });
});

describe("Reporting Validation — Trend Granularity & Inventory Summary", () => {
  it("defaults granularity to 'day' only when omitted and accepts day, week, month", () => {
    expect(
      validateSalesTrendRequest({
        startDate: "2025-07-01",
        endDate: "2025-07-31",
      })
    ).toEqual({
      valid: true,
      data: {
        startDate: "2025-07-01",
        endDate: "2025-07-31",
        granularity: "day",
      },
    });

    for (const g of ["day", "week", "month"] as const) {
      const res = validateProductionTrendRequest({
        startDate: "2025-07-01",
        endDate: "2025-07-31",
        granularity: g,
      });
      expect(res).toEqual({
        valid: true,
        data: {
          startDate: "2025-07-01",
          endDate: "2025-07-31",
          granularity: g,
        },
      });
    }
  });

  it("rejects unsupported granularities without silently falling back", () => {
    for (const bad of ["year", "quarter", "hour", "", null, 123]) {
      const res = validateReportTrendRequest({
        startDate: "2025-07-01",
        endDate: "2025-07-31",
        granularity: bad,
      });
      expect(res.valid).toBe(false);
      if (!res.valid) {
        expect(res.fieldErrors.granularity).toBeDefined();
      }
    }
  });

  it("accepts inventory summary request without dates and rejects non-object junk", () => {
    expect(validateInventorySummaryRequest()).toEqual({ valid: true, data: {} });
    expect(validateInventorySummaryRequest({})).toEqual({ valid: true, data: {} });
    expect(validateInventorySummaryRequest("invalid").valid).toBe(false);
    expect(validateInventorySummaryRequest([]).valid).toBe(false);
  });
});
