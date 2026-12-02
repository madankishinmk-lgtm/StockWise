import Link from "next/link";
import { StatCard } from "@/components/ui/StatCard";
import { SectionCard } from "@/components/ui/SectionCard";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { NavIcon } from "@/components/ui/NavIcon";
import type { ProductionDashboardData } from "@/services/dashboard";
import type { StockHealthStatus } from "@/services/reports";
import { formatDateTime } from "@/lib/utils";

interface ProductionDashboardViewProps {
  data: ProductionDashboardData;
}

const PRODUCTION_QUICK_ACTIONS = [
  { href: "/production", label: "Record Production", icon: "production" as const },
  { href: "/ingredients", label: "Ingredients", icon: "ingredients" as const },
  { href: "/recipes", label: "Recipes", icon: "recipes" as const },
  {
    href: "/ingredients/movements",
    label: "Stock Movements",
    icon: "box" as const,
  },
];

function stockBadgeVariant(
  status: StockHealthStatus
): "danger" | "warning" | "success" {
  if (status === "critical") return "danger";
  if (status === "low") return "warning";
  return "success";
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

/**
 * Operational-only Production Staff Dashboard.
 * Strictly excludes revenue, COGS, gross profit, and inventory valuation.
 */
export function ProductionDashboardView({
  data,
}: ProductionDashboardViewProps) {
  const ing = data.ingredientAlerts.data;
  const prod = data.productStock.data;
  const recentBatches = data.recentProduction.data ?? [];

  return (
    <div className="space-y-6">
      {/* Operational Quick Actions */}
      <nav
        aria-label="Production quick actions"
        className="flex flex-wrap gap-2"
      >
        {PRODUCTION_QUICK_ACTIONS.map((action) => (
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

      {/* Operational KPI Cards */}
      <section aria-label="Production operational metrics">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard
            title="Low-Stock Ingredients"
            value={
              data.ingredientAlerts.error
                ? "—"
                : String(ing?.low_stock_count ?? 0)
            }
            description={
              data.ingredientAlerts.error
                ? data.ingredientAlerts.error
                : `${ing?.critical_stock_count ?? 0} critical (0 stock) out of ${ing?.active_ingredient_count ?? 0} active ingredients`
            }
            icon={<NavIcon name="alert" className="h-5 w-5" />}
            variant={
              (ing?.critical_stock_count ?? 0) > 0
                ? "danger"
                : (ing?.low_stock_count ?? 0) > 0
                  ? "warning"
                  : "amber"
            }
          />
          <StatCard
            title="Finished-Product Stock"
            value={
              data.productStock.error
                ? "—"
                : `${new Intl.NumberFormat("en-US").format(prod?.total_units_on_hand ?? 0)} pcs`
            }
            description={
              data.productStock.error
                ? data.productStock.error
                : `${prod?.active_product_count ?? 0} active products · ${prod?.low_stock_count ?? 0} low/critical`
            }
            icon={<NavIcon name="box" className="h-5 w-5" />}
          />
          <StatCard
            title="Recent Production Batches"
            value={
              data.recentProduction.error
                ? "—"
                : String(recentBatches.length)
            }
            description="Latest recorded baking batches"
            icon={<NavIcon name="production" className="h-5 w-5" />}
          />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Raw Ingredient Alerts */}
        <SectionCard
          title="Low-Stock Raw Ingredients"
          description="Ingredients at or below minimum threshold (displayed in canonical base units)."
          headerAction={
            <Link
              href="/ingredients"
              className="text-xs font-medium text-[var(--color-amber-700)] hover:underline"
            >
              View Ingredients →
            </Link>
          }
        >
          {data.ingredientAlerts.error ? (
            <SectionErrorNotice message={data.ingredientAlerts.error} />
          ) : (ing?.alert_items.length ?? 0) === 0 ? (
            <EmptyState
              title="No low-stock ingredient alerts"
              description="All active raw ingredients are above their minimum stock threshold."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[var(--color-border)] text-left text-xs">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <th className="py-2 pr-3">Ingredient</th>
                    <th className="px-2 py-2 text-right">On Hand</th>
                    <th className="py-2 pl-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {ing!.alert_items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 pr-3">
                        <div className="font-medium text-[var(--color-text-primary)]">
                          {item.name}
                        </div>
                        <div className="font-mono text-[10px] text-[var(--color-text-muted)]">
                          {item.code} · Min {item.min_stock_threshold}{" "}
                          {item.base_unit}
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap font-medium text-[var(--color-text-primary)]">
                        {item.quantity_on_hand} {item.base_unit}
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

        {/* Finished-Product Stock */}
        <SectionCard
          title="Finished-Product Stock"
          description="Current available baked goods inventory."
          headerAction={
            <Link
              href="/products"
              className="text-xs font-medium text-[var(--color-amber-700)] hover:underline"
            >
              View Products →
            </Link>
          }
        >
          {data.productStock.error ? (
            <SectionErrorNotice message={data.productStock.error} />
          ) : (prod?.items.length ?? 0) === 0 ? (
            <EmptyState
              title="No active products found"
              description="Finished bakery products will appear here once configured."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[var(--color-border)] text-left text-xs">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <th className="py-2 pr-3">Product</th>
                    <th className="px-2 py-2 text-right">Available</th>
                    <th className="py-2 pl-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {prod!.items.map((item) => (
                    <tr key={item.id}>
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

      {/* Recent Production Batches */}
      <SectionCard
        title="Recent Production Batches"
        description="Latest recorded baking output (operational view)."
        headerAction={
          <Link
            href="/production"
            className="text-xs font-medium text-[var(--color-amber-700)] hover:underline"
          >
            Go to Production →
          </Link>
        }
      >
        {data.recentProduction.error ? (
          <SectionErrorNotice message={data.recentProduction.error} />
        ) : recentBatches.length === 0 ? (
          <EmptyState
            title="No production batches recorded yet"
            description="Record a production batch to update finished-product stock."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[var(--color-border)] text-left text-xs">
              <thead>
                <tr className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                  <th className="py-2 pr-3">Batch</th>
                  <th className="px-2 py-2">Product</th>
                  <th className="px-2 py-2">Date</th>
                  <th className="py-2 pl-2 text-right">Output</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]">
                {recentBatches.map((batch) => (
                  <tr key={batch.id}>
                    <td className="py-2 pr-3 font-mono font-medium text-[var(--color-text-primary)]">
                      {batch.reference_code}
                    </td>
                    <td className="px-2 py-2 text-[var(--color-text-primary)]">
                      {batch.product_name}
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
  );
}
