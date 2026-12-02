import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/ui/LoadingState";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { ReportsWorkspace } from "@/components/reports/ReportsWorkspace";
import { requireRouteAccess } from "@/lib/auth/server";
import {
  getJakartaTodayIsoDate,
  resolveReportDateRange,
} from "@/lib/reports/dates";
import {
  getIngredientMovementSummary,
  getInventorySummary,
  getProductSales,
  getProductionConsumption,
  getProductionSummary,
  getProductionTrend,
  getSalesSummary,
  getSalesTrend,
} from "@/services/reports";

export const metadata: Metadata = {
  title: "Reports",
};

interface ReportsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function ReportsContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<Record<string, string | string[] | undefined>>;
}) {
  const access = await requireRouteAccess("/reports");

  if (!access.authorized) {
    return (
      <AccessDeniedState
        userRole={access.user.role}
        resourceName="Financial & Operational Reports"
      />
    );
  }

  const resolvedParams = await searchParamsPromise;
  const todayIso = getJakartaTodayIsoDate();
  const { range, paramError } = resolveReportDateRange(
    resolvedParams.from,
    resolvedParams.to,
    todayIso
  );

  // Execute all 8 Owner-only reporting services in parallel on the server.
  // Each result carries its own error boundary so one failing section never
  // blocks the rest of the workspace.
  const [
    salesSummaryRes,
    salesTrendRes,
    productSalesRes,
    inventorySummaryRes,
    ingredientMovementsRes,
    productionSummaryRes,
    productionTrendRes,
    productionConsumptionRes,
  ] = await Promise.all([
    getSalesSummary(range),
    getSalesTrend({ ...range, granularity: "day" }),
    getProductSales(range),
    getInventorySummary(),
    getIngredientMovementSummary(range),
    getProductionSummary(range),
    getProductionTrend({ ...range, granularity: "day" }),
    getProductionConsumption(range),
  ]);

  return (
    <ReportsWorkspace
      dateRange={range}
      todayIso={todayIso}
      paramError={paramError}
      initialSalesGranularity="day"
      initialProductionGranularity="day"
      salesSummary={salesSummaryRes.data}
      salesSummaryError={salesSummaryRes.error?.message ?? null}
      salesTrend={salesTrendRes.data ?? []}
      salesTrendError={salesTrendRes.error?.message ?? null}
      productSales={productSalesRes.data ?? []}
      productSalesError={productSalesRes.error?.message ?? null}
      inventorySummary={inventorySummaryRes.data}
      inventorySummaryError={inventorySummaryRes.error?.message ?? null}
      ingredientMovements={ingredientMovementsRes.data ?? []}
      ingredientMovementsError={ingredientMovementsRes.error?.message ?? null}
      productionSummary={productionSummaryRes.data}
      productionSummaryError={productionSummaryRes.error?.message ?? null}
      productionTrend={productionTrendRes.data ?? []}
      productionTrendError={productionTrendRes.error?.message ?? null}
      productionConsumption={productionConsumptionRes.data ?? []}
      productionConsumptionError={
        productionConsumptionRes.error?.message ?? null
      }
    />
  );
}

export default function ReportsPage({ searchParams }: ReportsPageProps) {
  return (
    <Suspense fallback={<LoadingState />}>
      <ReportsContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}
