"use client";

import { useState, useTransition } from "react";
import { StatCard } from "@/components/ui/StatCard";
import { SectionCard } from "@/components/ui/SectionCard";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { NavIcon } from "@/components/ui/NavIcon";
import { TrendChart, type TrendChartDatum } from "@/components/reports/TrendChart";
import { fetchSalesTrendAction } from "@/app/actions/reports";
import {
  buildCsvContent,
  buildReportCsvFilename,
  downloadCsvFile,
} from "@/lib/reports/csv";
import {
  formatBucketLabel,
  formatCalendarDate,
  type ReportDateRange,
} from "@/lib/reports/dates";
import {
  REPORT_GRANULARITIES,
  type ReportGranularity,
} from "@/lib/validations/reports";
import type {
  ProductSalesReportRow,
  SalesSummaryReport,
  SalesTrendPoint,
} from "@/services/reports";
import { cn, formatCurrency } from "@/lib/utils";

type ProductSortKey =
  | "revenue"
  | "quantity_sold"
  | "estimated_gross_profit"
  | "estimated_gross_margin_pct"
  | "transaction_count"
  | "product_name";

interface SalesAndProductsSectionProps {
  dateRange: ReportDateRange;
  summary: SalesSummaryReport | null;
  summaryError: string | null;
  initialTrend: SalesTrendPoint[];
  initialTrendError: string | null;
  initialGranularity: ReportGranularity;
  productSales: ProductSalesReportRow[];
  productSalesError: string | null;
  onRetryPage: () => void;
}

export function SalesAndProductsSection({
  dateRange,
  summary,
  summaryError,
  initialTrend,
  initialTrendError,
  initialGranularity,
  productSales,
  productSalesError,
  onRetryPage,
}: SalesAndProductsSectionProps) {
  const [granularity, setGranularity] =
    useState<ReportGranularity>(initialGranularity);
  const [trend, setTrend] = useState<SalesTrendPoint[]>(initialTrend);
  const [trendError, setTrendError] = useState<string | null>(initialTrendError);
  const [isTrendPending, startTrendTransition] = useTransition();

  const [sortKey, setSortKey] = useState<ProductSortKey>("revenue");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  function handleGranularityChange(next: ReportGranularity) {
    setGranularity(next);
    setTrendError(null);
    startTrendTransition(async () => {
      const result = await fetchSalesTrendAction({
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
        granularity: next,
      });
      if (result.error) {
        setTrendError(result.error.message);
      } else {
        setTrend(result.data ?? []);
      }
    });
  }

  function handleSort(key: ProductSortKey) {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortKey(key);
      setSortDir(key === "product_name" ? "asc" : "desc");
    }
  }

  const sortedProducts = [...productSales].sort((a, b) => {
    const factor = sortDir === "asc" ? 1 : -1;
    if (sortKey === "product_name") {
      return a.product_name.localeCompare(b.product_name) * factor;
    }
    return (a[sortKey] - b[sortKey]) * factor;
  });

  function handleExportProductSalesCsv() {
    const csv = buildCsvContent(
      [
        { header: "Product Code", value: (r) => r.product_code },
        { header: "Product Name", value: (r) => r.product_name },
        { header: "Status", value: (r) => (r.is_active ? "Active" : "Inactive") },
        { header: "Units Sold (pcs)", value: (r) => r.quantity_sold },
        { header: "Transactions", value: (r) => r.transaction_count },
        { header: "Revenue (IDR)", value: (r) => r.revenue },
        { header: "Recorded COGS (IDR)", value: (r) => r.cogs },
        {
          header: "Estimated Gross Profit (IDR)",
          value: (r) => r.estimated_gross_profit,
        },
        {
          header: "Estimated Gross Margin (%)",
          value: (r) => r.estimated_gross_margin_pct,
        },
      ],
      sortedProducts
    );
    downloadCsvFile(buildReportCsvFilename("product-sales", dateRange), csv);
  }

  const chartData: TrendChartDatum[] = trend.map((pt) => ({
    label: formatBucketLabel(pt.bucket_date, granularity),
    sublabel: formatCalendarDate(pt.bucket_date),
    values: {
      revenue: pt.revenue,
      cogs: pt.cogs,
      estimated_gross_profit: pt.estimated_gross_profit,
    },
    meta: `${pt.transaction_count} tx`,
  }));

  return (
    <div className="space-y-6">
      {/* Sales KPI Summary */}
      {summaryError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
        >
          <span>{summaryError}</span>
          <button
            type="button"
            onClick={onRetryPage}
            className="rounded-md border border-red-300 bg-white px-3 py-1 font-medium text-red-700 hover:bg-red-50"
          >
            Retry
          </button>
        </div>
      ) : (
        <section aria-label="Sales KPI summary" className="space-y-3">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatCard
              title="Total Revenue (IDR)"
              value={formatCurrency(summary?.total_revenue ?? 0)}
              description="Gross sales revenue from completed transactions"
              icon={<NavIcon name="revenue" className="h-5 w-5" />}
              variant="amber"
            />
            <StatCard
              title="Recorded COGS (IDR)"
              value={formatCurrency(summary?.total_cogs ?? 0)}
              description="Historical finished-product weighted-average cost"
              icon={<NavIcon name="box" className="h-5 w-5" />}
            />
            <StatCard
              title="Estimated Gross Profit (IDR)"
              value={formatCurrency(summary?.estimated_gross_profit ?? 0)}
              description={`Margin: ${(summary?.estimated_gross_margin_pct ?? 0).toFixed(2)}% · Revenue minus recorded COGS (excludes operating expenses)`}
              icon={<NavIcon name="profit" className="h-5 w-5" />}
              variant="success"
            />
            <StatCard
              title="Completed Transactions"
              value={new Intl.NumberFormat("en-US").format(
                summary?.completed_transactions ?? 0
              )}
              description="Committed POS transactions in selected period"
              icon={<NavIcon name="sales" className="h-5 w-5" />}
            />
            <StatCard
              title="Average Transaction Value"
              value={formatCurrency(summary?.average_transaction_value ?? 0)}
              description="Total revenue divided by completed transactions"
              icon={<NavIcon name="reports" className="h-5 w-5" />}
            />
            <StatCard
              title="Units Sold"
              value={new Intl.NumberFormat("en-US").format(
                summary?.units_sold ?? 0
              )}
              description="Total finished bakery units sold across all items"
              icon={<NavIcon name="products" className="h-5 w-5" />}
            />
          </div>
          <p className="text-[11px] text-[var(--color-text-muted)]">
            Note: <strong>Estimated Gross Profit</strong> equals recorded sales
            revenue minus recorded COGS. Operating expenses (rent, utilities,
            payroll, overhead) are excluded and not tracked in StockWise.
          </p>
        </section>
      )}

      {/* Sales Trend Chart */}
      <SectionCard
        title="Sales & Estimated Gross Profit Trend"
        description="Gap-filled revenue, recorded COGS, and estimated gross profit grouped in Asia/Jakarta (WIB)."
        headerAction={
          <div
            className="inline-flex rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-secondary)] p-0.5"
            role="group"
            aria-label="Sales trend granularity"
          >
            {REPORT_GRANULARITIES.map((g) => (
              <button
                key={g}
                type="button"
                disabled={isTrendPending}
                onClick={() => handleGranularityChange(g)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors",
                  granularity === g
                    ? "bg-white text-[var(--color-text-primary)] shadow-xs"
                    : "text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
                )}
              >
                {g}
              </button>
            ))}
          </div>
        }
      >
        <TrendChart
          data={chartData}
          series={[
            { key: "revenue", label: "Revenue", color: "#d97706" },
            { key: "cogs", label: "Recorded COGS", color: "#78716c" },
            {
              key: "estimated_gross_profit",
              label: "Est. Gross Profit",
              color: "#15803d",
            },
          ]}
          valueFormat="currency"
          emptyTitle="No sales recorded in this period"
          emptyDescription="Completed POS transactions within the selected WIB date range will populate this trend chart."
          isLoading={isTrendPending}
          errorMessage={trendError}
          onRetry={() => handleGranularityChange(granularity)}
          ariaLabel="Sales revenue, COGS, and estimated gross profit trend chart"
        />
      </SectionCard>

      {/* Product Performance Table */}
      <SectionCard
        title="Product Sales Performance"
        description="Ranked using preserved historical sale_items price and cost snapshots (includes inactive products with historical sales)."
        headerAction={
          <button
            type="button"
            onClick={handleExportProductSalesCsv}
            disabled={sortedProducts.length === 0}
            className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Export CSV
          </button>
        }
      >
        {productSalesError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700"
          >
            <span>{productSalesError}</span>
            <button
              type="button"
              onClick={onRetryPage}
              className="rounded-md border border-red-300 bg-white px-3 py-1 font-medium text-red-700"
            >
              Retry
            </button>
          </div>
        ) : sortedProducts.length === 0 ? (
          <EmptyState
            title="No product sales in this period"
            description="No finished bakery items were sold during the selected date range."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[var(--color-border)] text-left text-xs">
              <thead>
                <tr className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                  <th className="py-2.5 pr-4">
                    <button
                      type="button"
                      onClick={() => handleSort("product_name")}
                      className="hover:text-[var(--color-text-primary)]"
                    >
                      Product {sortKey === "product_name" ? (sortDir === "asc" ? "↑" : "↓") : ""}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort("quantity_sold")}
                      className="hover:text-[var(--color-text-primary)]"
                    >
                      Units Sold {sortKey === "quantity_sold" ? (sortDir === "asc" ? "↑" : "↓") : ""}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort("transaction_count")}
                      className="hover:text-[var(--color-text-primary)]"
                    >
                      Tx {sortKey === "transaction_count" ? (sortDir === "asc" ? "↑" : "↓") : ""}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort("revenue")}
                      className="hover:text-[var(--color-text-primary)]"
                    >
                      Revenue {sortKey === "revenue" ? (sortDir === "asc" ? "↑" : "↓") : ""}
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">Recorded COGS</th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort("estimated_gross_profit")}
                      className="hover:text-[var(--color-text-primary)]"
                    >
                      Est. Gross Profit{" "}
                      {sortKey === "estimated_gross_profit"
                        ? sortDir === "asc"
                          ? "↑"
                          : "↓"
                        : ""}
                    </button>
                  </th>
                  <th className="py-2.5 pl-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort("estimated_gross_margin_pct")}
                      className="hover:text-[var(--color-text-primary)]"
                    >
                      Margin %{" "}
                      {sortKey === "estimated_gross_margin_pct"
                        ? sortDir === "asc"
                          ? "↑"
                          : "↓"
                        : ""}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {sortedProducts.map((row) => (
                  <tr
                    key={row.product_id}
                    className="hover:bg-[var(--color-surface-secondary)]/60"
                  >
                    <td className="py-2.5 pr-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-[var(--color-text-primary)]">
                          {row.product_name}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--color-text-muted)]">
                          {row.product_code}
                        </span>
                        {!row.is_active && (
                          <Badge variant="default" size="sm">
                            Inactive
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-medium text-[var(--color-text-primary)]">
                      {new Intl.NumberFormat("en-US").format(row.quantity_sold)}{" "}
                      <span className="text-[var(--color-text-muted)]">pcs</span>
                    </td>
                    <td className="px-3 py-2.5 text-right text-[var(--color-text-secondary)]">
                      {row.transaction_count}
                    </td>
                    <td className="px-3 py-2.5 text-right font-medium text-[var(--color-text-primary)]">
                      {formatCurrency(row.revenue)}
                    </td>
                    <td className="px-3 py-2.5 text-right text-[var(--color-text-secondary)]">
                      {formatCurrency(row.cogs)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-medium text-green-700">
                      {formatCurrency(row.estimated_gross_profit)}
                    </td>
                    <td className="py-2.5 pl-3 text-right text-[var(--color-text-secondary)]">
                      {row.estimated_gross_margin_pct.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
