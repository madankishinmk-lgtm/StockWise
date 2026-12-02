import { Badge } from "@/components/ui/Badge";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { OwnerDashboardView } from "@/components/dashboard/OwnerDashboardView";
import { ProductionDashboardView } from "@/components/dashboard/ProductionDashboardView";
import { CashierDashboardView } from "@/components/dashboard/CashierDashboardView";
import { DashboardRefreshControls } from "@/components/dashboard/DashboardRefreshControls";
import { requireRouteAccess } from "@/lib/auth/server";
import { canViewFinancialData, getRoleLabel } from "@/lib/auth/roles";
import {
  getCashierDashboardData,
  getOwnerDashboardData,
  getProductionDashboardData,
} from "@/services/dashboard";

function DashboardLoadError({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
    >
      {message}
    </div>
  );
}

export async function DashboardContent() {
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

  let body: React.ReactNode = null;
  let lastUpdatedIso: string | null = null;

  if (isOwner) {
    const ownerRes = await getOwnerDashboardData();
    lastUpdatedIso = ownerRes.data?.generatedAtIso ?? null;
    body =
      ownerRes.error || !ownerRes.data ? (
        <DashboardLoadError
          message={
            ownerRes.error?.message ?? "Unable to load the Owner dashboard."
          }
        />
      ) : (
        <OwnerDashboardView data={ownerRes.data} />
      );
  } else if (isProduction) {
    const prodRes = await getProductionDashboardData();
    lastUpdatedIso = prodRes.data?.generatedAtIso ?? null;
    body =
      prodRes.error || !prodRes.data ? (
        <DashboardLoadError
          message={
            prodRes.error?.message ?? "Unable to load the Production dashboard."
          }
        />
      ) : (
        <ProductionDashboardView data={prodRes.data} />
      );
  } else if (isCashier) {
    const cashierRes = await getCashierDashboardData();
    lastUpdatedIso = cashierRes.data?.generatedAtIso ?? null;
    body =
      cashierRes.error || !cashierRes.data ? (
        <DashboardLoadError
          message={
            cashierRes.error?.message ?? "Unable to load the Cashier dashboard."
          }
        />
      ) : (
        <CashierDashboardView data={cashierRes.data} />
      );
  }

  const resolvedLastUpdatedIso = lastUpdatedIso ?? new Date().toISOString();

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Dashboard"
        description={
          isOwner
            ? "Live owner overview for single-location bakery sales, inventory health, production activity, and estimated gross profit."
            : isProduction
              ? "Operational production workspace for raw ingredient alerts, finished-product stock, and recent baking batches."
              : "Operational cashier workspace for available bakery products and your recent POS sales."
        }
        action={
          <div className="flex max-w-full flex-col items-start gap-2 sm:items-end">
            <Badge variant="amber" size="md">
              {getRoleLabel(user.role)}
            </Badge>
            <DashboardRefreshControls lastUpdatedIso={resolvedLastUpdatedIso} />
          </div>
        }
      />

      {body}
    </div>
  );
}
