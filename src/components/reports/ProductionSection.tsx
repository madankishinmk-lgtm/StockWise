"use client";

import { useState, useTransition } from "react";
import { StatCard } from "@/components/ui/StatCard";
import { SectionCard } from "@/components/ui/SectionCard";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { NavIcon } from "@/components/ui/NavIcon";
import { TrendChart, type TrendChartDatum } from "@/components/reports/TrendChart";
import { fetchProductionTrendAction } from "@/app/actions/reports";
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
  ProductionConsumptionRow,
  ProductionSummaryReport,
  ProductionTrendPoint,
} from "@/services/reports";
import { cn, formatCurrency } from "@/lib/utils";

interface ProductionSectionProps {
  dateRange: ReportDateRange;
  summary: ProductionSummaryReport | null;
  summaryError: string | null;
  initialTrend: ProductionTrendPoint[];
  initialTrendError: string | null;
  initialGranularity: ReportGranularity;
  consumption: ProductionConsumptionRow[];
  consumptionError: string | null;
  onRetryPage: () => void;
}

function formatQty(value: number): string {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 3,
  }).format(value);
}

export function ProductionSection({
  dateRange,
  summary,
  summaryError,
  initialTrend,
  initialTrendError,
  initialGranularity,
  consumption,
  consumptionError,
  onRetryPage,
}: ProductionSectionProps) {
  const [granularity, setGranularity] =
    useState<ReportGranularity>(initialGranularity);
  const [trend, setTrend] = useState<ProductionTrendPoint[]>(initialTrend);
  const [trendError, setTrendError] = useState<string | null>(initialTrendError);
  const [isTrendPending, startTrendTransition] = useTransition();

  function handleGranularityChange(next: ReportGranularity) {
    setGranularity(next);
    setTrendError(null);
    startTrendTransition(async () => {
      const result = await fetchProductionTrendAction({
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

  function handleExportProductionBreakdownCsv() {
    const items = summary?.product_breakdown ?? [];
    const csv = buildCsvContent(
      [
        { header: "Product Code", value: (r) => r.product_code },
        { header: "Product Name", value: (r) => r.product_name },
        { header: "Status", value: (r) => (r.is_active ? "Active" : "Inactive") },
        { header: "Batches", value: (r) => r.batch_count },
        { header: "Units Produced (pcs)", value: (r) => r.units_produced },
        { header: "Total Production Cost (IDR)", value: (r) => r.total_cost },
        {
          header: "Weighted Avg Unit Cost (IDR)",
          value: (r) => r.average_unit_cost,
        },
      ],
      items
    );
    downloadCsvFile(buildReportCsvFilename("production-by-product", dateRange), csv);
  }

  function handleExportConsumptionCsv() {
    const csv = buildCsvContent(
      [
        { header: "Ingredient Code", value: (r) => r.ingredient_code },
        { header: "Ingredient Name", value: (r) => r.ingredient_name },
        { header: "Status", value: (r) => (r.is_active ? "Active" : "Inactive") },
        { header: "Consumed Quantity", value: (r) => r.total_consumed_quantity },
        { header: "Base Unit", value: (r) => r.base_unit },
        { header: "Recorded Cost (IDR)", value: (r) => r.total_cost },
        {
          header: "Production Batches",
          value: (r) => r.production_batch_count,
        },
      ],
      consumption
    );
    downloadCsvFile(
      buildReportCsvFilename("production-consumption", dateRange),
      csv
    );
  }

  const chartData: TrendChartDatum[] = trend.map((pt) => ({
    label: formatBucketLabel(pt.bucket_date, granularity),
    sublabel: formatCalendarDate(pt.bucket_date),
    values: {
      production_cost: pt.production_cost,
    },
    meta: `${pt.batch_count} batches · ${pt.units_produced} pcs`,
  }));

  return (
    <div className="space-y-6">
      {/* Production Summary KPIs */}
      {summaryError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
        >
          <span>{summaryError}</span>
          <button
            type="button"
            onClick={onRetryPage}
            className="rounded-md border border-red-300 bg-white px-3 py-1 font-medium text-red-700"
          >
            Retry
          </button>
        </div>
      ) : (
        <section aria-label="Production KPI summary">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Total Batches"
              value={new Intl.NumberFormat("en-US").format(
                summary?.total_batches ?? 0
              )}
              description="Completed baking batches in selected period"
              icon={<NavIcon name="production" className="h-5 w-5" />}
              variant="amber"
            />
            <StatCard
              title="Units Produced"
              value={new Intl.NumberFormat("en-US").format(
                summary?.total_units_produced ?? 0
              )}
              description="Total finished bakery units added to stock"
              icon={<NavIcon name="box" className="h-5 w-5" />}
            />
            <StatCard
              title="Production Cost (IDR)"
              value={formatCurrency(summary?.total_production_cost ?? 0)}
              description="Total historical ingredient cost consumed"
              icon={<NavIcon name="revenue" className="h-5 w-5" />}
            />
            <StatCard
              title="Avg Cost / Unit (IDR)"
              value={
                (summary?.total_units_produced ?? 0) > 0
                  ? formatCurrency(summary?.average_unit_cost ?? 0)
                  : "—"
              }
              description="Weighted average cost across produced units"
              icon={<NavIcon name="reports" className="h-5 w-5" />}
            />
          </div>
        </section>
      )}

      {/* Production Trend Chart */}
      <SectionCard
        title="Production Cost & Output Trend"
        description="Gap-filled production ingredient cost grouped in Asia/Jakarta (WIB) with batch and unit counts on hover."
        headerAction={
          <div
            className="inline-flex rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-secondary)] p-0.5"
            role="group"
            aria-label="Production trend granularity"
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
            {
              key: "production_cost",
              label: "Production Cost (IDR)",
              color: "#b45309",
            },
          ]}
          valueFormat="currency"
          emptyTitle="No production batches in this period"
          emptyDescription="Completed production batches within the selected WIB range will populate this trend chart."
          isLoading={isTrendPending}
          errorMessage={trendError}
          onRetry={() => handleGranularityChange(granularity)}
          ariaLabel="Production cost trend chart"
        />
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Production Volume by Product */}
        <SectionCard
          title="Production Output by Product"
          description="Includes historical production of inactive products."
          headerAction={
            <button
              type="button"
              onClick={handleExportProductionBreakdownCsv}
              disabled={(summary?.product_breakdown.length ?? 0) === 0}
              className="rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)] disabled:opacity-50"
            >
              Export CSV
            </button>
          }
        >
          {(summary?.product_breakdown.length ?? 0) === 0 ? (
            <EmptyState
              title="No production output recorded"
              description="No finished bakery products were produced in the selected period."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[var(--color-border)] text-left text-xs">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <th className="py-2 pr-3">Product</th>
                    <th className="px-2 py-2 text-right">Batches</th>
                    <th className="px-2 py-2 text-right">Units</th>
                    <th className="py-2 pl-2 text-right">Total Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {summary!.product_breakdown.map((row) => (
                    <tr
                      key={row.product_id}
                      className="hover:bg-[var(--color-surface-secondary)]/60"
                    >
                      <td className="py-2 pr-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-[var(--color-text-primary)]">
                            {row.product_name}
                          </span>
                          {!row.is_active && (
                            <Badge variant="default" size="sm">
                              Inactive
                            </Badge>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-[var(--color-text-muted)]">
                          {row.product_code} · Avg{" "}
                          {formatCurrency(row.average_unit_cost)}/unit
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right text-[var(--color-text-secondary)]">
                        {row.batch_count}
                      </td>
                      <td className="px-2 py-2 text-right font-medium text-[var(--color-text-primary)]">
                        {row.units_produced}{" "}
                        <span className="font-normal text-[var(--color-text-muted)]">
                          pcs
                        </span>
                      </td>
                      <td className="py-2 pl-2 text-right whitespace-nowrap font-medium text-[var(--color-text-primary)]">
                        {formatCurrency(row.total_cost)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        {/* Ingredient Consumption from Production */}
        <SectionCard
          title="Production Ingredient Consumption"
          description="Authoritative consumption from production_consumptions filtered by batch produced_at (zero double-counting)."
          headerAction={
            <button
              type="button"
              onClick={handleExportConsumptionCsv}
              disabled={consumption.length === 0}
              className="rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)] disabled:opacity-50"
            >
              Export CSV
            </button>
          }
        >
          {consumptionError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700"
            >
              <span>{consumptionError}</span>
              <button
                type="button"
                onClick={onRetryPage}
                className="rounded-md border border-red-300 bg-white px-3 py-1 font-medium text-red-700"
              >
                Retry
              </button>
            </div>
          ) : consumption.length === 0 ? (
            <EmptyState
              title="No production consumption recorded"
              description="Raw ingredients consumed by production batches during this period will appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[var(--color-border)] text-left text-xs">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <th className="py-2 pr-3">Ingredient</th>
                    <th className="px-2 py-2 text-right">Consumed</th>
                    <th className="px-2 py-2 text-right">Batches</th>
                    <th className="py-2 pl-2 text-right">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {consumption.map((row) => (
                    <tr
                      key={row.ingredient_id}
                      className="hover:bg-[var(--color-surface-secondary)]/60"
                    >
                      <td className="py-2 pr-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-[var(--color-text-primary)]">
                            {row.ingredient_name}
                          </span>
                          {!row.is_active && (
                            <Badge variant="default" size="sm">
                              Inactive
                            </Badge>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-[var(--color-text-muted)]">
                          {row.ingredient_code}
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap font-medium text-[var(--color-text-primary)]">
                        {formatQty(row.total_consumed_quantity)}{" "}
                        <span className="font-normal text-[var(--color-text-muted)]">
                          {row.base_unit}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right text-[var(--color-text-secondary)]">
                        {row.production_batch_count}
                      </td>
                      <td className="py-2 pl-2 text-right whitespace-nowrap font-medium text-[var(--color-text-primary)]">
                        {formatCurrency(row.total_cost)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
