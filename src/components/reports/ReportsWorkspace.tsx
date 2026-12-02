"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { DateRangeBar } from "@/components/reports/DateRangeBar";
import { SalesAndProductsSection } from "@/components/reports/SalesAndProductsSection";
import { InventoryAndMovementsSection } from "@/components/reports/InventoryAndMovementsSection";
import { ProductionSection } from "@/components/reports/ProductionSection";
import type { ReportDateRange } from "@/lib/reports/dates";
import type { ReportGranularity } from "@/lib/validations/reports";
import type {
  IngredientMovementSummaryRow,
  InventorySummaryReport,
  ProductSalesReportRow,
  ProductionConsumptionRow,
  ProductionSummaryReport,
  ProductionTrendPoint,
  SalesSummaryReport,
  SalesTrendPoint,
} from "@/services/reports";
import { cn } from "@/lib/utils";

type ReportSectionTab = "all" | "sales" | "inventory" | "production";

const SECTION_TABS: ReadonlyArray<{ key: ReportSectionTab; label: string }> = [
  { key: "all", label: "All Reports" },
  { key: "sales", label: "Sales & Products" },
  { key: "inventory", label: "Inventory & Movements" },
  { key: "production", label: "Production" },
];

export interface ReportsWorkspaceProps {
  dateRange: ReportDateRange;
  todayIso: string;
  paramError: string | null;
  initialSalesGranularity: ReportGranularity;
  initialProductionGranularity: ReportGranularity;
  salesSummary: SalesSummaryReport | null;
  salesSummaryError: string | null;
  salesTrend: SalesTrendPoint[];
  salesTrendError: string | null;
  productSales: ProductSalesReportRow[];
  productSalesError: string | null;
  inventorySummary: InventorySummaryReport | null;
  inventorySummaryError: string | null;
  ingredientMovements: IngredientMovementSummaryRow[];
  ingredientMovementsError: string | null;
  productionSummary: ProductionSummaryReport | null;
  productionSummaryError: string | null;
  productionTrend: ProductionTrendPoint[];
  productionTrendError: string | null;
  productionConsumption: ProductionConsumptionRow[];
  productionConsumptionError: string | null;
}

export function ReportsWorkspace({
  dateRange,
  todayIso,
  paramError,
  initialSalesGranularity,
  initialProductionGranularity,
  salesSummary,
  salesSummaryError,
  salesTrend,
  salesTrendError,
  productSales,
  productSalesError,
  inventorySummary,
  inventorySummaryError,
  ingredientMovements,
  ingredientMovementsError,
  productionSummary,
  productionSummaryError,
  productionTrend,
  productionTrendError,
  productionConsumption,
  productionConsumptionError,
}: ReportsWorkspaceProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<ReportSectionTab>("all");
  const [isPending, startTransition] = useTransition();

  function handleApplyRange(next: ReportDateRange) {
    const params = new URLSearchParams({
      from: next.startDate,
      to: next.endDate,
    });
    startTransition(() => {
      router.push(`/reports?${params.toString()}`);
    });
  }

  function handleRefresh() {
    startTransition(() => {
      router.refresh();
    });
  }

  const rangeKey = `${dateRange.startDate}:${dateRange.endDate}`;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Reports & Analytics"
        description="Owner-only financial, sales, inventory valuation, ingredient movement, and production performance analytics."
        action={
          <Badge variant="amber" size="md">
            Owner Only
          </Badge>
        }
      />

      {paramError && (
        <div
          role="alert"
          className="rounded-xl border border-yellow-200 bg-yellow-50 px-4 py-3 text-xs text-yellow-800"
        >
          Invalid URL date parameters ({paramError}). Showing default Last 30
          days in Asia/Jakarta (WIB).
        </div>
      )}

      <DateRangeBar
        key={rangeKey}
        activeRange={dateRange}
        todayIso={todayIso}
        isPending={isPending}
        onApplyRange={handleApplyRange}
        onRefresh={handleRefresh}
      />

      {/* Section filter tabs */}
      <div
        className="flex flex-wrap items-center gap-1.5 border-b border-[var(--color-border)] pb-3"
        role="tablist"
        aria-label="Report sections"
      >
        {SECTION_TABS.map((tab) => {
          const selected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                selected
                  ? "bg-[var(--color-text-primary)] text-white"
                  : "text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]"
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Sections */}
      <div
        className={cn("space-y-8 transition-opacity", isPending && "opacity-70")}
      >
        {(activeTab === "all" || activeTab === "sales") && (
          <SalesAndProductsSection
            key={`sales-${rangeKey}`}
            dateRange={dateRange}
            summary={salesSummary}
            summaryError={salesSummaryError}
            initialTrend={salesTrend}
            initialTrendError={salesTrendError}
            initialGranularity={initialSalesGranularity}
            productSales={productSales}
            productSalesError={productSalesError}
            onRetryPage={handleRefresh}
          />
        )}

        {(activeTab === "all" || activeTab === "inventory") && (
          <InventoryAndMovementsSection
            dateRange={dateRange}
            inventory={inventorySummary}
            inventoryError={inventorySummaryError}
            movements={ingredientMovements}
            movementsError={ingredientMovementsError}
            onRetryPage={handleRefresh}
          />
        )}

        {(activeTab === "all" || activeTab === "production") && (
          <ProductionSection
            key={`prod-${rangeKey}`}
            dateRange={dateRange}
            summary={productionSummary}
            summaryError={productionSummaryError}
            initialTrend={productionTrend}
            initialTrendError={productionTrendError}
            initialGranularity={initialProductionGranularity}
            consumption={productionConsumption}
            consumptionError={productionConsumptionError}
            onRetryPage={handleRefresh}
          />
        )}
      </div>
    </div>
  );
}
