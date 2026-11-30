import { Suspense } from "react";
import type { Metadata } from "next";
import { StatCard } from "@/components/ui/StatCard";
import { SectionCard } from "@/components/ui/SectionCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { PlaceholderBanner } from "@/components/ui/PlaceholderBanner";
import { Badge } from "@/components/ui/Badge";
import { PageHeader } from "@/components/ui/PageHeader";
import { NavIcon } from "@/components/ui/NavIcon";
import { LoadingState } from "@/components/ui/LoadingState";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { requireRouteAccess } from "@/lib/auth/server";
import { canViewFinancialData, getRoleLabel } from "@/lib/auth/roles";

export const metadata: Metadata = {
  title: "Dashboard",
};

async function DashboardContent() {
  const access = await requireRouteAccess("/dashboard");

  if (!access.authorized) {
    return (
      <AccessDeniedState
        userRole={access.user.role}
        resourceName="the Dashboard"
      />
    );
  }

  const { user } = access;
  const isOwner = canViewFinancialData(user.role);
  const isProduction = user.role === "production_staff";
  const isCashier = user.role === "cashier";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Dashboard"
        description={
          isOwner
            ? "Owner overview for single-location bakery inventory, production, sales, and financial summaries."
            : isProduction
              ? "Production operational workspace for raw ingredient stock, recipes, and finished baked goods."
              : "Cashier operational workspace for available bakery products and your sales activity."
        }
        action={
          <Badge variant="amber" size="md">
            {getRoleLabel(user.role)}
          </Badge>
        }
      />

      <PlaceholderBanner message="Authentication and server-side RBAC are active. Live inventory, production, sales, and reporting metrics will be connected in Phases 3 and 4 without fabricated figures." />

      {/* ── Owner View: Financial + Operational Placeholders ── */}
      {isOwner && (
        <>
          <section aria-label="Key financial and operational metrics">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                title="Revenue (IDR)"
                value="—"
                description="Total sales revenue (planned Phase 4)"
                icon={<NavIcon name="revenue" className="h-5 w-5" />}
                variant="amber"
                isPlaceholder
              />
              <StatCard
                title="Estimated Gross Profit (IDR)"
                value="—"
                description="Revenue minus recorded COGS (excludes operating expenses)"
                icon={<NavIcon name="profit" className="h-5 w-5" />}
                variant="default"
                isPlaceholder
              />
              <StatCard
                title="Low-Stock Ingredients"
                value="—"
                description="Raw ingredients at or below minimum stock threshold"
                icon={<NavIcon name="alert" className="h-5 w-5" />}
                variant="default"
                isPlaceholder
              />
              <StatCard
                title="Sales Transactions"
                value="—"
                description="Completed POS transactions (planned Phase 3)"
                icon={<NavIcon name="sales" className="h-5 w-5" />}
                variant="default"
                isPlaceholder
              />
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard
              title="Low-Stock Ingredients"
              description="Raw ingredients at or below minimum threshold"
              isPlaceholder
              headerAction={
                <Badge variant="warning" size="sm">
                  Phase 3+
                </Badge>
              }
            >
              <EmptyState
                title="No live stock alerts yet"
                description="Raw ingredient stock alerts will appear here once stock intake and production batch recording are enabled."
                icon={
                  <NavIcon
                    name="alert"
                    className="h-10 w-10"
                    strokeWidth={1.25}
                  />
                }
              />
            </SectionCard>

            <SectionCard
              title="Finished-Product Stock"
              description="Available baked goods inventory separate from raw ingredients"
              isPlaceholder
              headerAction={
                <Badge variant="warning" size="sm">
                  Phase 3+
                </Badge>
              }
            >
              <EmptyState
                title="No finished-product counts yet"
                description="Finished-product balances will populate here once production batches are recorded."
                icon={
                  <NavIcon
                    name="box"
                    className="h-10 w-10"
                    strokeWidth={1.25}
                  />
                }
              />
            </SectionCard>
          </div>

          <SectionCard
            title="Recent Transactions"
            description="Latest recorded sales transactions — most recent first"
            isPlaceholder
            headerAction={
              <Badge variant="warning" size="sm">
                Phase 3+
              </Badge>
            }
          >
            <EmptyState
              title="No transactions recorded"
              description="Completed sales transactions with preserved historical prices and COGS will appear here once the Sales/POS module is active."
              icon={
                <NavIcon
                  name="sales"
                  className="h-10 w-10"
                  strokeWidth={1.25}
                />
              }
            />
          </SectionCard>
        </>
      )}

      {/* ── Production Staff View: Operational Placeholders Only (No Financials / Sales) ── */}
      {isProduction && (
        <>
          <section aria-label="Production operational metrics">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <StatCard
                title="Low-Stock Ingredients"
                value="—"
                description="Raw ingredients at or below minimum threshold"
                icon={<NavIcon name="alert" className="h-5 w-5" />}
                variant="amber"
                isPlaceholder
              />
              <StatCard
                title="Finished-Product Stock"
                value="—"
                description="Available baked goods units in inventory"
                icon={<NavIcon name="box" className="h-5 w-5" />}
                variant="default"
                isPlaceholder
              />
              <StatCard
                title="Production Batches"
                value="—"
                description="Completed baking batches (planned Phase 3)"
                icon={<NavIcon name="production" className="h-5 w-5" />}
                variant="default"
                isPlaceholder
              />
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard
              title="Low-Stock Ingredients"
              description="Raw ingredients required for upcoming production"
              isPlaceholder
              headerAction={
                <Badge variant="warning" size="sm">
                  Phase 3+
                </Badge>
              }
            >
              <EmptyState
                title="No live ingredient alerts yet"
                description="Operational ingredient stock quantities will appear here once inventory operations are active."
                icon={
                  <NavIcon
                    name="alert"
                    className="h-10 w-10"
                    strokeWidth={1.25}
                  />
                }
              />
            </SectionCard>

            <SectionCard
              title="Finished-Product Stock"
              description="Current finished baked goods available"
              isPlaceholder
              headerAction={
                <Badge variant="warning" size="sm">
                  Phase 3+
                </Badge>
              }
            >
              <EmptyState
                title="No production output recorded yet"
                description="Finished-product stock quantities updated by production batches will appear here in Phase 3."
                icon={
                  <NavIcon
                    name="box"
                    className="h-10 w-10"
                    strokeWidth={1.25}
                  />
                }
              />
            </SectionCard>
          </div>
        </>
      )}

      {/* ── Cashier View: Sales & Active Product Placeholders Only (No Financials / Ingredients) ── */}
      {isCashier && (
        <>
          <section aria-label="Cashier operational metrics">
            <div className="grid gap-4 sm:grid-cols-2">
              <StatCard
                title="Available Finished Products"
                value="—"
                description="Active bakery products ready for sale"
                icon={<NavIcon name="box" className="h-5 w-5" />}
                variant="amber"
                isPlaceholder
              />
              <StatCard
                title="Your Sales Transactions"
                value="—"
                description="POS transactions recorded under your account (planned Phase 3)"
                icon={<NavIcon name="sales" className="h-5 w-5" />}
                variant="default"
                isPlaceholder
              />
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard
              title="Finished-Product Availability"
              description="Active bakery items available for point-of-sale"
              isPlaceholder
              headerAction={
                <Badge variant="warning" size="sm">
                  Phase 3+
                </Badge>
              }
            >
              <EmptyState
                title="No finished-product stock available yet"
                description="Active product availability counts will appear here once inventory and production modules are connected."
                icon={
                  <NavIcon
                    name="box"
                    className="h-10 w-10"
                    strokeWidth={1.25}
                  />
                }
              />
            </SectionCard>

            <SectionCard
              title="Your Recent Sales"
              description="Latest POS transactions recorded by your account"
              isPlaceholder
              headerAction={
                <Badge variant="warning" size="sm">
                  Phase 3+
                </Badge>
              }
            >
              <EmptyState
                title="No sales recorded yet"
                description="Your completed POS transactions will appear here once the Sales module is enabled in Phase 3."
                icon={
                  <NavIcon
                    name="sales"
                    className="h-10 w-10"
                    strokeWidth={1.25}
                  />
                }
              />
            </SectionCard>
          </div>
        </>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <DashboardContent />
    </Suspense>
  );
}
