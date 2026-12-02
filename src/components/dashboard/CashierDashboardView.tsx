import Link from "next/link";
import { StatCard } from "@/components/ui/StatCard";
import { SectionCard } from "@/components/ui/SectionCard";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { NavIcon } from "@/components/ui/NavIcon";
import type { CashierDashboardData } from "@/services/dashboard";
import { formatCurrency, formatDateTime } from "@/lib/utils";

interface CashierDashboardViewProps {
  data: CashierDashboardData;
}

const CASHIER_QUICK_ACTIONS = [
  { href: "/sales", label: "Open POS / Record Sale", icon: "sales" as const },
  { href: "/products", label: "View Products", icon: "products" as const },
];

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
 * Operational-only Cashier Dashboard.
 * Strictly excludes COGS, gross profit, inventory valuation, and raw ingredients.
 */
export function CashierDashboardView({ data }: CashierDashboardViewProps) {
  const products = data.sellableProducts.data;
  const ownSales = data.recentOwnSales.data;

  return (
    <div className="space-y-6">
      {/* Quick Actions */}
      <nav aria-label="Cashier quick actions" className="flex flex-wrap gap-2">
        {CASHIER_QUICK_ACTIONS.map((action) => (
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

      {/* Cashier KPI Summary */}
      <section aria-label="Cashier operational metrics">
        <div className="grid gap-4 sm:grid-cols-2">
          <StatCard
            title="Sellable Products In Stock"
            value={
              data.sellableProducts.error
                ? "—"
                : `${products?.in_stock_product_count ?? 0} / ${products?.active_product_count ?? 0}`
            }
            description={
              data.sellableProducts.error
                ? data.sellableProducts.error
                : `${new Intl.NumberFormat("en-US").format(products?.total_units_available ?? 0)} total units available · ${products?.out_of_stock_product_count ?? 0} out of stock`
            }
            icon={<NavIcon name="box" className="h-5 w-5" />}
            variant="amber"
          />
          <StatCard
            title="Your Recorded Sales"
            value={
              data.recentOwnSales.error
                ? "—"
                : new Intl.NumberFormat("en-US").format(
                    ownSales?.total_own_transactions ?? 0
                  )
            }
            description={
              data.recentOwnSales.error
                ? data.recentOwnSales.error
                : "Completed POS transactions recorded under your account"
            }
            icon={<NavIcon name="sales" className="h-5 w-5" />}
          />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Finished-Product Availability */}
        <SectionCard
          title="Finished-Product Availability"
          description="Active bakery products ready for point-of-sale."
          headerAction={
            <Link
              href="/sales"
              className="text-xs font-medium text-[var(--color-amber-700)] hover:underline"
            >
              Open POS →
            </Link>
          }
        >
          {data.sellableProducts.error ? (
            <SectionErrorNotice message={data.sellableProducts.error} />
          ) : (products?.items.length ?? 0) === 0 ? (
            <EmptyState
              title="No active products available"
              description="Active bakery products will appear here once added by the Owner."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[var(--color-border)] text-left text-xs">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <th className="py-2 pr-3">Product</th>
                    <th className="px-2 py-2 text-right">Price</th>
                    <th className="py-2 pl-2 text-right">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {products!.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 pr-3">
                        <div className="font-medium text-[var(--color-text-primary)]">
                          {item.name}
                        </div>
                        <div className="font-mono text-[10px] text-[var(--color-text-muted)]">
                          {item.code}
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right whitespace-nowrap text-[var(--color-text-secondary)]">
                        {formatCurrency(item.selling_price)}
                      </td>
                      <td className="py-2 pl-2 text-right whitespace-nowrap">
                        <Badge
                          variant={
                            item.quantity_on_hand > 0 ? "success" : "danger"
                          }
                          size="sm"
                        >
                          {item.quantity_on_hand} pcs
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>

        {/* Cashier's Own Recent Sales */}
        <SectionCard
          title="Your Recent Sales"
          description="Latest completed POS transactions recorded under your account."
          headerAction={
            <Link
              href="/sales?tab=history"
              className="text-xs font-medium text-[var(--color-amber-700)] hover:underline"
            >
              Sales History →
            </Link>
          }
        >
          {data.recentOwnSales.error ? (
            <SectionErrorNotice message={data.recentOwnSales.error} />
          ) : (ownSales?.recent_sales.length ?? 0) === 0 ? (
            <EmptyState
              title="No sales recorded yet"
              description="Your completed POS transactions will appear here."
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
                  {ownSales!.recent_sales.map((sale) => (
                    <tr key={sale.id}>
                      <td className="py-2 pr-3 font-mono font-medium text-[var(--color-text-primary)]">
                        {sale.reference_code}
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
      </div>
    </div>
  );
}
