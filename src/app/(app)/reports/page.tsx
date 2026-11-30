import { Suspense } from "react";
import type { Metadata } from "next";
import { PlaceholderBanner } from "@/components/ui/PlaceholderBanner";
import { PageHeader } from "@/components/ui/PageHeader";
import { UnavailableState } from "@/components/ui/UnavailableState";
import { LoadingState } from "@/components/ui/LoadingState";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { requireRouteAccess } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Reports" };

async function ReportsContent() {
  const access = await requireRouteAccess("/reports");

  if (!access.authorized) {
    return (
      <AccessDeniedState
        userRole={access.user.role}
        resourceName="Financial & Stock Reports"
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Reports"
        description="Revenue, recorded COGS, estimated gross profit, and stock movement summaries."
      />
      <PlaceholderBanner message="Server-side RBAC is active (Owner / Administrator only). Financial reporting with Recharts will be implemented in Phase 4." />
      <UnavailableState
        phaseLabel="Planned — Phase 4"
        title="Financial & stock reports are not active yet"
        description="This owner-only module will present revenue, recorded COGS, estimated gross profit (revenue minus recorded COGS, excluding operating expenses), and full stock movement history."
      />
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <ReportsContent />
    </Suspense>
  );
}
