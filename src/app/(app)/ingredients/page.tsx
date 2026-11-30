import { Suspense } from "react";
import type { Metadata } from "next";
import { PlaceholderBanner } from "@/components/ui/PlaceholderBanner";
import { PageHeader } from "@/components/ui/PageHeader";
import { UnavailableState } from "@/components/ui/UnavailableState";
import { LoadingState } from "@/components/ui/LoadingState";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { requireRouteAccess } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Ingredients" };

async function IngredientsContent() {
  const access = await requireRouteAccess("/ingredients");

  if (!access.authorized) {
    return (
      <AccessDeniedState
        userRole={access.user.role}
        resourceName="Ingredients"
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Ingredients"
        description="Manage raw ingredient inventory, reorder thresholds, and stock replenishment."
      />
      <PlaceholderBanner message="Server-side RBAC is active. Ingredient CRUD and stock intake will be implemented in the next operational phase." />
      <UnavailableState
        phaseLabel="Planned — Next Phase"
        title="Ingredient management is not active yet"
        description="This module will allow authorized staff to view raw ingredients in canonical base units (g, ml, pcs), monitor low-stock thresholds, and record stock replenishment."
      />
    </div>
  );
}

export default function IngredientsPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <IngredientsContent />
    </Suspense>
  );
}
