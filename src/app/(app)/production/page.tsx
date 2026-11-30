import { Suspense } from "react";
import type { Metadata } from "next";
import { PlaceholderBanner } from "@/components/ui/PlaceholderBanner";
import { PageHeader } from "@/components/ui/PageHeader";
import { UnavailableState } from "@/components/ui/UnavailableState";
import { LoadingState } from "@/components/ui/LoadingState";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { requireRouteAccess } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Production" };

async function ProductionContent() {
  const access = await requireRouteAccess("/production");

  if (!access.authorized) {
    return (
      <AccessDeniedState
        userRole={access.user.role}
        resourceName="Production"
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Production"
        description="Record production batches to deduct raw ingredients and increase finished-product stock."
      />
      <PlaceholderBanner message="Server-side RBAC is active. Atomic production recording will be implemented in Phase 3." />
      <UnavailableState
        phaseLabel="Planned — Phase 3"
        title="Production recording is not active yet"
        description="This module will let authorized production staff record completed batches. Each batch will atomically deduct raw ingredients, increment finished-product stock, preserve production cost, and prevent negative inventory."
      />
    </div>
  );
}

export default function ProductionPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <ProductionContent />
    </Suspense>
  );
}
