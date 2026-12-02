import Link from "next/link";
import { StatCard } from "@/components/ui/StatCard";
import { SectionCard } from "@/components/ui/SectionCard";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { NavIcon } from "@/components/ui/NavIcon";
import {
  TrendChart,
  type TrendChartDatum,
} from "@/components/reports/TrendChart";
import {
  formatBucketLabel,
  formatCalendarDate,
} from "@/lib/reports/dates";
import type { OwnerDashboardData } from "@/services/dashboard";
import type { StockHealthStatus } from "@/services/reports";
import { formatCurrency, formatDateTime } from "@/lib/utils";

interface OwnerDashboardViewProps {
  data: OwnerDashboardData;
}

const OWNER_QUICK_ACTIONS = [
  { href: "/sales", label: "Record Sale", icon: "sales" as const },
  { href: "/production", label: "Production", icon: "production" as const },
  { href: "/ingredients", label: "Ingredients", icon: "ingredients" as const },
  { href: "/products", label: "Products", icon: "products" as const },
  {
    href: "/ingredients/movements",
    label: "Stock Movements",
    icon: "box" as const,
  },
  { href: "/reports", label: "Full Reports", icon: "reports" as const },
];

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

function SectionErrorNotice({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
    >
      {message}
    </div>
  );
}

export function OwnerDashboardView({ data }: OwnerDashboardViewProps) {
  const sales = data.todaySales.data;
  const inv = data.inventoryHealth.data;
  const prod = data.todayProduction.data;
  const trendPoints = data.salesTrend7d.data ?? [];
  const recentSales = data.recentSales.data ?? [];
  const recentBatches = data.recentProduction.data ?? [];

  const trendChartData: TrendChartDatum[] = trendPoints.map((pt) => ({
    label: formatBucketLabel(pt.bucket_date, "day"),
    sublabel: formatCalendarDate(pt.bucket_date),
    values: {
      revenue: pt.revenue,
      estimated_gross_profit: pt.estimated_gross_profit,
    },
    meta: `${pt.transaction_count} tx`,
  }));

  const totalAlerts =
    (inv?.low_stock_ingredient_count ?? 0) +
    (inv?.low_stock_product_count ?? 0);
  const totalCritical =
    (inv?.critical_ingredient_count ?? 0) + (inv?.critical_product_count ?? 0);

  return (
    <div className="space-y-6">
      {/* Actionable Operational Alert Banner (only when alerts exist) */}
      {inv && totalAlerts > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-amber-300)] bg-[var(--color-amber-50)] px-4 py-3 text-xs text-[var(--color-amber-900)]"
        >
          <div className="flex items-center gap-2.5">
            <NavIcon
              name="alert"
              className="h-4 w-4 shrink-0 text-[var(--color-amber-700)]"
            />
            <span>
              <strong>Operational Stock Alert:</strong>{" "}
              {inv.low_stock_ingredient_count} raw ingredient(s) and{" "}
              {inv.low_stock_product_count} finished product(s) are at or below
              minimum threshold
              {totalCritical > 0
                ? ` (${totalCritical} critical at 0 stock)`
                : ""}
              .
            </span>
          </div>
          <div className="flex items-center gap-2">
            {inv.low_stock_ingredient_count > 0 && (
              <Link
                href="/ingredients"
                className="rounded-md bg-[var(--color-amber-600)] px-2.5 py-1 font-medium text-white hover:bg-[var(--color-amber-700)]"
              >
                Review Ingredients
              </Link>
            )}
            {inv.low_stock_product_count > 0 && (
              <Link
                href="/products"
                className="rounded-md border border-[var(--color-amber-300)] bg-white px-2.5 py-1 font-medium text-[var(--color-amber-900)] hover:bg-[var(--color-amber-100)]"
              >
                Review Products
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Quick Actions */}
      <nav aria-label="Owner quick actions" className="flex flex-wrap gap-2">
        {OWNER_QUICK_ACTIONS.map((action) => (
          <Link
            key={action.href}
            href={action.href}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-text-secondary)] shadow-xs transition-colors hover:border-[var(--color-amber-300)] hover:bg-[var(--color-amber-50)] hover:text-[var(--color-amber-900)]"
          >
            <NavIcon name={action.icon} className="h-3.5 w-3.5" />
            {action.label}
          </Link>
        ))}
      </nav>

      {/* Today's Business KPI Overview */}
      <section aria-label="Today's business performance" className="space-y-2.5">
        {data.todaySales.error ? (
          <SectionErrorNotice message={data.todaySales.error} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              title="Today's Revenue (IDR)"
              value={formatCurrency(sales?.total_revenue ?? 0)}
              description={`${sales?.completed_transactions ?? 0} completed sales · ${sales?.units_sold ?? 0} units sold (${formatCalendarDate(data.todayIso)} WIB)`}
              icon={<NavIcon name="revenue" className="h-5 w-5" />}
              variant="amber"
            />
            <StatCard
              title="Today's Est. Gross Profit"
              value={formatCurrency(sales?.estimated_gross_profit ?? 0)}
              description={`Margin ${(sales?.estimated_gross_margin_pct ?? 0).toFixed(2)}% · Revenue minus recorded COGS (excludes operating expenses)`}
              icon={<NavIcon name="profit" className="h-5 w-5" />}
              variant="success"
            />
            <StatCard
              title="Avg Transaction Value"
              value={formatCurrency(sales?.average_transaction_value ?? 0)}
              description={`Recorded COGS today: ${formatCurrency(sales?.total_cogs ?? 0)}`}
              icon={<NavIcon name="sales" className="h-5 w-5" />}
            />
            <StatCard
              title="Inventory Valuation"
              value={
                data.inventoryHealth.error
                  ? "—"
                  : formatCurrency(inv?.total_inventory_valuation ?? 0)
              }
              description={
                data.inventoryHealth.error
                  ? data.inventoryHealth.error
                  : `${inv?.low_stock_ingredient_count ?? 0} low ingredients · ${inv?.low_stock_product_count ?? 0} low products`
              }
              icon={<NavIcon name="box" className="h-5 w-5" />}
              variant={
                totalCritical > 0
                  ? "danger"
                  : totalAlerts > 0
                    ? "warning"
                    : "default"
              }
            />
          </div>
        )}
      </section>

      {/* 7-Day Sales Trend Chart */}
      <SectionCard
        title="7-Day Sales Trend (WIB)"
        description="Daily revenue and estimated gross profit over the last 7 days in Asia/Jakarta."
        headerAction={
          <Link
            href="/reports"
            className="text-xs font-medium text-[var(--color-amber-700)] hover:underline"
          >
            Open Reports →
          </Link>
        }
      >
        <TrendChart
          data={trendChartData}
          series={[
            { key: "revenue", label: "Revenue", color: "#d97706" },
            {
              key: "estimated_gross_profit",
              label: "Est. Gross Profit",
              color: "#15803d",
            },
          ]}
          valueFormat="currency"
          emptyTitle="No sales recorded in the last 7 days"
          emptyDescription="Completed POS transactions will populate this 7-day trend automatically."
          errorMessage={data.salesTrend7d.error}
          ariaLabel="7-day sales revenue and estimated gross profit trend"
        />
      </SectionCard>

      {/* Inventory Health: Low/Critical Raw Ingredients & Finished Products */}
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard
          title="Raw Ingredient Stock Alerts"
          description="Active ingredients at or below minimum threshold (shown in canonical base units)."
          headerAction={
            <Link
              href="/ingredients"
              className="text-xs font-medium text-[var(--color-amber-700)] hover:underline"
            >
              Manage →
            </Link>
          }
        >
          {data.inventoryHealth.error ? (
            <SectionErrorNotice message={data.inventoryHealth.error} />
          ) : (inv?.alert_ingredients.length ?? 0) === 0 ? (
            <EmptyState
              title="All active ingredients are healthy"
              description="No raw ingredients are currently at or below their minimum stock threshold."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[var(--color-border)] text-left text-xs">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <th className="py-2 pr-3">Ingredient</th>
                    <th className="px-2 py-2 text-right">On Hand</th>
                    <th className="px-2 py-2 text-right">Min</th>
                    <th className="py-2 pl-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {inv!.alert_ingredients.map((item) => (
                    <tr key={item.ingredient_id}>
                      <td className="py-2 pr-3">
                        <div className="font-medium text-[var(--color-text-primary)]">
                          {item.name}
                        </div>
                        <div className="font-mono text-[10px] text-[var(--color-text-muted)]">
                          {item.code}
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap font-medium text-[var(--color-text-primary)]">
                        {formatQty(item.quantity_on_hand)} {item.base_unit}
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap text-[var(--color-text-muted)]">
                        {formatQty(item.min_stock_threshold)} {item.base_unit}
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <Badge
                          variant={stockBadgeVariant(item.stock_status)}
                          size="sm"
                        >
                          {item.stock_status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Finished-Product Stock Alerts"
          description={`Total finished units on hand: ${new Intl.NumberFormat("en-US").format(inv?.total_product_units_on_hand ?? 0)} pcs · Valuation: ${formatCurrency(inv?.product_inventory_valuation ?? 0)}`}
          headerAction={
            <Link
              href="/products"
              className="text-xs font-medium text-[var(--color-amber-700)] hover:underline"
            >
              Manage →
            </Link>
          }
        >
          {data.inventoryHealth.error ? (
            <SectionErrorNotice message={data.inventoryHealth.error} />
          ) : (inv?.alert_products.length ?? 0) === 0 ? (
            <EmptyState
              title="All active products are stocked"
              description="No finished bakery products are currently at or below their minimum threshold."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[var(--color-border)] text-left text-xs">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <th className="py-2 pr-3">Product</th>
                    <th className="px-2 py-2 text-right">Available</th>
                    <th className="px-2 py-2 text-right">Min</th>
                    <th className="py-2 pl-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {inv!.alert_products.map((item) => (
                    <tr key={item.product_id}>
                      <td className="py-2 pr-3">
                        <div className="font-medium text-[var(--color-text-primary)]">
                          {item.name}
                        </div>
                        <div className="font-mono text-[10px] text-[var(--color-text-muted)]">
                          {item.code}
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap font-medium text-[var(--color-text-primary)]">
                        {item.quantity_on_hand} pcs
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap text-[var(--color-text-muted)]">
                        {item.min_stock_threshold} pcs
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <Badge
                          variant={stockBadgeVariant(item.stock_status)}
                          size="sm"
                        >
                          {item.stock_status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Recent Sales & Today's Production Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard
          title="Recent Sales Transactions"
          description="Latest 5 completed POS sales (most recent first)."
          headerAction={
            <Link
              href="/sales"
              className="text-xs font-medium text-[var(--color-amber-700)] hover:underline"
            >
              View Sales →
            </Link>
          }
        >
          {data.recentSales.error ? (
            <SectionErrorNotice message={data.recentSales.error} />
          ) : recentSales.length === 0 ? (
            <EmptyState
              title="No sales recorded yet"
              description="Completed POS transactions will appear here automatically."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[var(--color-border)] text-left text-xs">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <th className="py-2 pr-3">Reference</th>
                    <th className="px-2 py-2">Date</th>
                    <th className="px-2 py-2 text-right">Items</th>
                    <th className="py-2 pl-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {recentSales.map((sale) => (
                    <tr key={sale.id}>
                      <td className="py-2 pr-3">
                        <div className="font-mono font-medium text-[var(--color-text-primary)]">
                          {sale.reference_code}
                        </div>
                        <div className="text-[10px] text-[var(--color-text-muted)]">
                          {sale.sold_by_name}
                        </div>
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap text-[var(--color-text-secondary)]">
                        {formatDateTime(sale.sold_at)}
                      </td>
                      <td className="px-2 py-2 text-right text-[var(--color-text-secondary)]">
                        {sale.item_count}
                      </td>
                      <td className="py-2 pl-2 text-right whitespace-nowrap font-medium text-[var(--color-text-primary)]">
                        {formatCurrency(sale.total_revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Production Activity"
          description={
            data.todayProduction.error
              ? "Latest completed baking batches."
              : `Today: ${prod?.total_batches ?? 0} batches · ${prod?.total_units_produced ?? 0} pcs · Cost ${formatCurrency(prod?.total_production_cost ?? 0)}`
          }
          headerAction={
            <Link
              href="/production"
              className="text-xs font-medium text-[var(--color-amber-700)] hover:underline"
            >
              Manage →
            </Link>
          }
        >
          {data.todayProduction.error && (
            <div className="mb-3">
              <SectionErrorNotice message={data.todayProduction.error} />
            </div>
          )}

          {data.recentProduction.error ? (
            <SectionErrorNotice message={data.recentProduction.error} />
          ) : recentBatches.length === 0 ? (
            <EmptyState
              title="No production batches recorded yet"
              description="Completed baking batches will appear here with output quantities."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[var(--color-border)] text-left text-xs">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <th className="py-2 pr-3">Batch / Product</th>
                    <th className="px-2 py-2">Date</th>
                    <th className="py-2 pl-2 text-right">Output</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {recentBatches.map((batch) => (
                    <tr key={batch.id}>
                      <td className="py-2 pr-3">
                        <div className="font-medium text-[var(--color-text-primary)]">
                          {batch.product_name}
                        </div>
                        <div className="font-mono text-[10px] text-[var(--color-text-muted)]">
                          {batch.reference_code} · {batch.produced_by_name}
                        </div>
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap text-[var(--color-text-secondary)]">
                        {formatDateTime(batch.produced_at)}
                      </td>
                      <td className="py-2 pl-2 text-right whitespace-nowrap font-medium text-[var(--color-text-primary)]">
                        {batch.quantity_produced} pcs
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
