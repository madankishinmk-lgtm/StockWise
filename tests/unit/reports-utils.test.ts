import { describe, expect, it } from "vitest";
import {
  buildCsvContent,
  buildReportCsvFilename,
  escapeCsvCell,
} from "@/lib/reports/csv";
import {
  detectDatePreset,
  formatBucketLabel,
  formatCalendarDate,
  getJakartaTodayIsoDate,
  getPresetDateRange,
  resolveReportDateRange,
} from "@/lib/reports/dates";

describe("Reports Date Utilities (Asia/Jakarta WIB)", () => {
  it("computes WIB calendar date near UTC midnight without day drift", () => {
    // 2025-07-01 17:15:00Z is 2025-07-02 00:15:00 WIB (Asia/Jakarta)
    const utcNearMidnight = new Date("2025-07-01T17:15:00.000Z");
    expect(getJakartaTodayIsoDate(utcNearMidnight)).toBe("2025-07-02");

    // 2025-07-01 16:45:00Z is 2025-07-01 23:45:00 WIB
    const utcBeforeWibMidnight = new Date("2025-07-01T16:45:00.000Z");
    expect(getJakartaTodayIsoDate(utcBeforeWibMidnight)).toBe("2025-07-01");
  });

  it("calculates all 6 date presets accurately including month/year boundaries", () => {
    const today = "2025-03-05";

    expect(getPresetDateRange("today", today)).toEqual({
      startDate: "2025-03-05",
      endDate: "2025-03-05",
    });
    expect(getPresetDateRange("yesterday", today)).toEqual({
      startDate: "2025-03-04",
      endDate: "2025-03-04",
    });
    expect(getPresetDateRange("last_7_days", today)).toEqual({
      startDate: "2025-02-27",
      endDate: "2025-03-05",
    });
    expect(getPresetDateRange("last_30_days", today)).toEqual({
      startDate: "2025-02-04",
      endDate: "2025-03-05",
    });
    expect(getPresetDateRange("this_month", today)).toEqual({
      startDate: "2025-03-01",
      endDate: "2025-03-05",
    });
    expect(getPresetDateRange("last_month", today)).toEqual({
      startDate: "2025-02-01",
      endDate: "2025-02-28",
    });

    // Year boundary check for last_month in January
    expect(getPresetDateRange("last_month", "2025-01-10")).toEqual({
      startDate: "2024-12-01",
      endDate: "2024-12-31",
    });
  });

  it("detects presets vs custom ranges and resolves invalid URL params safely", () => {
    const today = "2025-07-15";
    expect(
      detectDatePreset({ startDate: "2025-07-09", endDate: "2025-07-15" }, today)
    ).toBe("last_7_days");
    expect(
      detectDatePreset({ startDate: "2025-07-01", endDate: "2025-07-10" }, today)
    ).toBe("custom");

    const fallback = resolveReportDateRange("2025-08-10", "2025-08-01", today);
    expect(fallback.paramError).toMatch(/cannot be later/i);
    expect(fallback.range).toEqual(getPresetDateRange("last_30_days", today));
  });

  it("formats calendar dates and trend bucket labels deterministically", () => {
    expect(formatCalendarDate("2025-07-01")).toBe("01 Jul 2025");
    expect(formatBucketLabel("2025-07-01", "day")).toBe("01 Jul");
    expect(formatBucketLabel("2025-07-07", "week")).toBe("Wk 07 Jul");
    expect(formatBucketLabel("2025-07-01", "month")).toBe("Jul 2025");
  });
});

describe("Reports CSV Export Utility — Escaping & Formula-Injection Protection", () => {
  it("neutralizes spreadsheet formula-injection prefixes including after leading whitespace", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");
    expect(escapeCsvCell("-10+20")).toBe("'-10+20");
    expect(escapeCsvCell("@HYPERLINK(\"http://evil\")")).toBe(
      "\"'@HYPERLINK(\"\"http://evil\"\")\""
    );
    expect(escapeCsvCell("  =1+1")).toBe("'  =1+1");
    // Numeric negative values remain numeric (not formula strings)
    expect(escapeCsvCell(-1500)).toBe("-1500");
  });

  it("applies RFC-4180 quoting for commas, quotes, and newlines and includes UTF-8 BOM", () => {
    const csv = buildCsvContent(
      [
        { header: "Product", value: (r: { name: string; price: number }) => r.name },
        { header: "Price (IDR)", value: (r: { name: string; price: number }) => r.price },
      ],
      [
        { name: 'Bread, "Special"', price: 18000 },
        { name: "=Injected", price: 12000 },
      ]
    );

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('Product,Price (IDR)\r\n');
    expect(csv).toContain('"Bread, ""Special""",18000\r\n');
    expect(csv).toContain("'=Injected,12000\r\n");
  });

  it("builds clean report filenames with and without date ranges", () => {
    expect(
      buildReportCsvFilename("product-sales", {
        startDate: "2025-07-01",
        endDate: "2025-07-31",
      })
    ).toBe("stockwise-product-sales-2025-07-01_to_2025-07-31.csv");

    expect(buildReportCsvFilename("ingredient-inventory")).toBe(
      "stockwise-ingredient-inventory-snapshot.csv"
    );
  });
});
