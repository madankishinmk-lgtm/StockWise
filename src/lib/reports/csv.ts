/**
 * StockWise — Safe RFC-4180 CSV Export Utility
 *
 * Includes spreadsheet formula-injection neutralization so cells beginning
 * with `=`, `+`, `-`, `@`, tab, or carriage-return characters (even after
 * leading whitespace) are safely prefixed with a single quote (`'`).
 */

export type CsvCellValue = string | number | boolean | null | undefined;

export interface CsvColumn<Row> {
  header: string;
  value: (row: Row) => CsvCellValue;
}

const FORMULA_TRIGGER_REGEX = /^[\s]*[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection and applies RFC-4180 escaping.
 */
export function escapeCsvCell(raw: CsvCellValue): string {
  if (raw === null || raw === undefined) {
    return "";
  }

  let str = String(raw);

  // Neutralize formula injection for string values (numeric negatives like -1500
  // are safe numeric values when raw is a finite number, whereas strings starting
  // with =, +, -, @, tab, or CR are neutralized).
  if (typeof raw === "string" && FORMULA_TRIGGER_REGEX.test(str)) {
    str = `'${str}`;
  }

  const needsQuotes =
    str.includes(",") ||
    str.includes('"') ||
    str.includes("\n") ||
    str.includes("\r");

  if (needsQuotes) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/**
 * Builds an RFC-4180 CSV string with UTF-8 BOM for clean Excel compatibility.
 */
export function buildCsvContent<Row>(
  columns: readonly CsvColumn<Row>[],
  rows: readonly Row[]
): string {
  const headerLine = columns
    .map((col) => escapeCsvCell(col.header))
    .join(",");

  const dataLines = rows.map((row) =>
    columns.map((col) => escapeCsvCell(col.value(row))).join(",")
  );

  return `\uFEFF${[headerLine, ...dataLines].join("\r\n")}\r\n`;
}

/**
 * Builds a clean, filesystem-safe CSV filename.
 */
export function buildReportCsvFilename(
  slug: string,
  range?: { startDate: string; endDate: string }
): string {
  const safeSlug = slug.replace(/[^a-z0-9-_]/gi, "-").toLowerCase();
  if (range) {
    return `stockwise-${safeSlug}-${range.startDate}_to_${range.endDate}.csv`;
  }
  return `stockwise-${safeSlug}-snapshot.csv`;
}

/**
 * Triggers a browser CSV file download (client-side only).
 */
export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
