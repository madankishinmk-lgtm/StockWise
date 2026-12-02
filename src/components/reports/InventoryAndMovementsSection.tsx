"use client";

import { StatCard } from "@/components/ui/StatCard";
import { SectionCard } from "@/components/ui/SectionCard";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { NavIcon } from "@/components/ui/NavIcon";
import { MOVEMENT_TYPE_META } from "@/lib/validations/movements";
import {
  buildCsvContent,
  buildReportCsvFilename,
  downloadCsvFile,
} from "@/lib/reports/csv";
import type { ReportDateRange } from "@/lib/reports/dates";
import type {
  IngredientMovementSummaryRow,
  InventorySummaryReport,
  StockHealthStatus,
} from "@/services/reports";
import { formatCurrency } from "@/lib/utils";

interface InventoryAndMovementsSectionProps {
  dateRange: ReportDateRange;
  inventory: InventorySummaryReport | null;
  inventoryError: string | null;
  movements: IngredientMovementSummaryRow[];
  movementsError: string | null;
  onRetryPage: () => void;
}

function stockBadgeVariant(
  status: StockHealthStatus
): "danger" | "warning" | "success" {
  if (status === "critical") return "danger";
  if (status === "low") return "warning";
  return "success";
}

function formatQty(value: number): string {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 3,
  }).format(value);
}

export function InventoryAndMovementsSection({
  dateRange,
  inventory,
  inventoryError,
  movements,
  movementsError,
  onRetryPage,
}: InventoryAndMovementsSectionProps) {
  function handleExportIngredientStockCsv() {
    const items = inventory?.ingredient_stock_items ?? [];
    const csv = buildCsvContent(
      [
        { header: "Code", value: (r) => r.code },
        { header: "Ingredient Name", value: (r) => r.name },
        { header: "Status", value: (r) => (r.is_active ? "Active" : "Inactive") },
        { header: "Quantity On Hand", value: (r) => r.quantity_on_hand },
        { header: "Base Unit", value: (r) => r.base_unit },
        { header: "Min Threshold", value: (r) => r.min_stock_threshold },
        { header: "Stock Health", value: (r) => r.stock_status },
        {
          header: "Weighted Avg Unit Cost (IDR)",
          value: (r) => r.weighted_avg_unit_cost,
        },
        { header: "Total Valuation (IDR)", value: (r) => r.total_value },
      ],
      items
    );
    downloadCsvFile(buildReportCsvFilename("ingredient-inventory"), csv);
  }

  function handleExportMovementsCsv() {
    const csv = buildCsvContent(
      [
        {
          header: "Movement Type",
          value: (r) => MOVEMENT_TYPE_META[r.movement_type].label,
        },
        { header: "Event Count", value: (r) => r.event_count },
        {
          header: "Signed Value Change (IDR)",
          value: (r) => r.total_value_change,
        },
        { header: "Absolute Value (IDR)", value: (r) => r.total_abs_value },
      ],
      movements
    );
    downloadCsvFile(
      buildReportCsvFilename("ingredient-movements-summary", dateRange),
      csv
    );
  }

  const totalMovementEvents = movements.reduce(
    (acc, row) => acc + row.event_count,
    0
  );

  return (
    <div className="space-y-6">
      {/* Point-in-time Inventory Overview */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
              Current Inventory Snapshot
            </h2>
            <p className="text-xs text-[var(--color-text-muted)]">
              Point-in-time stock levels and weighted-average IDR valuations
              (independent of the selected date range).
            </p>
          </div>
          <Badge variant="amber" size="sm">
            Point-in-time snapshot
          </Badge>
        </div>

        {inventoryError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
          >
            <span>{inventoryError}</span>
            <button
              type="button"
              onClick={onRetryPage}
              className="rounded-md border border-red-300 bg-white px-3 py-1 font-medium text-red-700"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                title="Total Inventory Value"
                value={formatCurrency(inventory?.total_inventory_valuation ?? 0)}
                description="Combined raw ingredients + finished products (IDR)"
                icon={<NavIcon name="revenue" className="h-5 w-5" />}
                variant="amber"
              />
              <StatCard
                title="Ingredient Valuation"
                value={formatCurrency(
                  inventory?.ingredient_inventory_valuation ?? 0
                )}
                description={`${inventory?.active_ingredient_count ?? 0} active ingredients (quantities tracked per base unit)`}
                icon={<NavIcon name="ingredients" className="h-5 w-5" />}
              />
              <StatCard
                title="Finished-Product Value"
                value={formatCurrency(
                  inventory?.product_inventory_valuation ?? 0
                )}
                description={`${new Intl.NumberFormat("en-US").format(inventory?.total_product_units_on_hand ?? 0)} units across ${inventory?.active_product_count ?? 0} active products`}
                icon={<NavIcon name="products" className="h-5 w-5" />}
              />
              <StatCard
                title="Low / Critical Alerts"
                value={`${inventory?.low_stock_ingredient_count ?? 0} ing · ${inventory?.low_stock_product_count ?? 0} prd`}
                description={`Critical (0 stock): ${inventory?.critical_ingredient_count ?? 0} ingredients, ${inventory?.critical_product_count ?? 0} products`}
                icon={<NavIcon name="alert" className="h-5 w-5" />}
                variant={
                  (inventory?.critical_ingredient_count ?? 0) > 0 ||
                  (inventory?.critical_product_count ?? 0) > 0
                    ? "danger"
                    : (inventory?.low_stock_ingredient_count ?? 0) > 0 ||
                        (inventory?.low_stock_product_count ?? 0) > 0
                      ? "warning"
                      : "success"
                }
              />
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              {/* Ingredient Stock Levels Table */}
              <SectionCard
                title="Raw Ingredient Stock & Valuation"
                description="Quantities are displayed in each ingredient's canonical base unit (g, ml, pcs) — never summed across incompatible units."
                headerAction={
                  <button
                    type="button"
                    onClick={handleExportIngredientStockCsv}
                    disabled={(inventory?.ingredient_stock_items.length ?? 0) === 0}
                    className="rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)] disabled:opacity-50"
                  >
                    Export CSV
                  </button>
                }
              >
                {(inventory?.ingredient_stock_items.length ?? 0) === 0 ? (
                  <EmptyState
                    title="No raw ingredients found"
                    description="Ingredients added in the Ingredients catalog will appear here with live stock levels and valuation."
                  />
                ) : (
                  <div className="max-h-[340px] overflow-auto">
                    <table className="min-w-full divide-y divide-[var(--color-border)] text-left text-xs">
                      <thead className="sticky top-0 bg-white">
                        <tr className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                          <th className="py-2 pr-3">Ingredient</th>
                          <th className="px-2 py-2 text-right">On Hand</th>
                          <th className="px-2 py-2">Status</th>
                          <th className="py-2 pl-2 text-right">Valuation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border)]">
                        {inventory!.ingredient_stock_items.map((item) => (
                          <tr
                            key={item.ingredient_id}
                            className="hover:bg-[var(--color-surface-secondary)]/60"
                          >
                            <td className="py-2 pr-3">
                              <div className="font-medium text-[var(--color-text-primary)]">
                                {item.name}
                              </div>
                              <div className="font-mono text-[10px] text-[var(--color-text-muted)]">
                                {item.code}
                                {!item.is_active ? " · Inactive" : ""}
                              </div>
                            </td>
                            <td className="px-2 py-2 text-right whitespace-nowrap text-[var(--color-text-primary)]">
                              <span className="font-medium">
                                {formatQty(item.quantity_on_hand)}
                              </span>{" "}
                              <span className="text-[var(--color-text-muted)]">
                                {item.base_unit}
                              </span>
                            </td>
                            <td className="px-2 py-2">
                              <Badge
                                variant={stockBadgeVariant(item.stock_status)}
                                size="sm"
                              >
                                {item.stock_status}
                              </Badge>
                            </td>
                            <td className="py-2 pl-2 text-right whitespace-nowrap font-medium text-[var(--color-text-primary)]">
                              {formatCurrency(item.total_value)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </SectionCard>

              {/* Finished Product Stock Table */}
              <SectionCard
                title="Finished-Product Stock & Valuation"
                description="Current finished baked goods available for sale with weighted-average production cost."
              >
                {(inventory?.product_stock_items.length ?? 0) === 0 ? (
                  <EmptyState
                    title="No finished products found"
                    description="Products added in the Products catalog will appear here with available units and valuation."
                  />
                ) : (
                  <div className="max-h-[340px] overflow-auto">
                    <table className="min-w-full divide-y divide-[var(--color-border)] text-left text-xs">
                      <thead className="sticky top-0 bg-white">
                        <tr className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                          <th className="py-2 pr-3">Product</th>
                          <th className="px-2 py-2 text-right">Units</th>
                          <th className="px-2 py-2">Status</th>
                          <th className="py-2 pl-2 text-right">Valuation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-border)]">
                        {inventory!.product_stock_items.map((item) => (
                          <tr
                            key={item.product_id}
                            className="hover:bg-[var(--color-surface-secondary)]/60"
                          >
                            <td className="py-2 pr-3">
                              <div className="font-medium text-[var(--color-text-primary)]">
                                {item.name}
                              </div>
                              <div className="font-mono text-[10px] text-[var(--color-text-muted)]">
                                {item.code}
                                {!item.is_active ? " · Inactive" : ""}
                              </div>
                            </td>
                            <td className="px-2 py-2 text-right whitespace-nowrap font-medium text-[var(--color-text-primary)]">
                              {item.quantity_on_hand}{" "}
                              <span className="font-normal text-[var(--color-text-muted)]">
                                pcs
                              </span>
                            </td>
                            <td className="px-2 py-2">
                              <Badge
                                variant={stockBadgeVariant(item.stock_status)}
                                size="sm"
                              >
                                {item.stock_status}
                              </Badge>
                            </td>
                            <td className="py-2 pl-2 text-right whitespace-nowrap font-medium text-[var(--color-text-primary)]">
                              {formatCurrency(item.total_value)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </SectionCard>
            </div>
          </>
        )}
      </div>

      {/* Date-Bounded Ingredient Movement Summary */}
      <SectionCard
        title="Ingredient Movements Summary (Selected Period)"
        description="Event counts and IDR valuation impact by movement category. Quantities are intentionally not summed across mixed base units (g, ml, pcs)."
        headerAction={
          <button
            type="button"
            onClick={handleExportMovementsCsv}
            disabled={movements.length === 0}
            className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)] disabled:opacity-50"
          >
            Export CSV
          </button>
        }
      >
        {movementsError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700"
          >
            <span>{movementsError}</span>
            <button
              type="button"
              onClick={onRetryPage}
              className="rounded-md border border-red-300 bg-white px-3 py-1 font-medium text-red-700"
            >
              Retry
            </button>
          </div>
        ) : totalMovementEvents === 0 ? (
          <EmptyState
            title="No ingredient movements in this period"
            description="Stock intake, production consumption, and manual adjustments within the selected WIB range will summarize here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[var(--color-border)] text-left text-xs">
              <thead>
                <tr className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                  <th className="py-2.5 pr-4">Movement Type</th>
                  <th className="px-3 py-2.5 text-right">Events</th>
                  <th className="px-3 py-2.5 text-right">
                    Net Value Impact (IDR)
                  </th>
                  <th className="py-2.5 pl-3 text-right">
                    Total Magnitude (IDR)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {movements.map((row) => {
                  const meta = MOVEMENT_TYPE_META[row.movement_type];
                  return (
                    <tr
                      key={row.movement_type}
                      className="hover:bg-[var(--color-surface-secondary)]/60"
                    >
                      <td className="py-2.5 pr-4">
                        <Badge variant={meta.badgeVariant} size="sm">
                          {meta.label}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium text-[var(--color-text-primary)]">
                        {new Intl.NumberFormat("en-US").format(row.event_count)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium text-[var(--color-text-primary)]">
                        {formatCurrency(row.total_value_change)}
                      </td>
                      <td className="py-2.5 pl-3 text-right text-[var(--color-text-secondary)]">
                        {formatCurrency(row.total_abs_value)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}
