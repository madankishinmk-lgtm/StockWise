import { Suspense } from "react";
import type { Metadata } from "next";
import { PlaceholderBanner } from "@/components/ui/PlaceholderBanner";
import { PageHeader } from "@/components/ui/PageHeader";
import { UnavailableState } from "@/components/ui/UnavailableState";
import { LoadingState } from "@/components/ui/LoadingState";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { requireRouteAccess } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Recipes" };

async function RecipesContent() {
  const access = await requireRouteAccess("/recipes");

  if (!access.authorized) {
    return (
      <AccessDeniedState userRole={access.user.role} resourceName="Recipes" />
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Recipes"
        description="Define per-unit raw ingredient formulas for each finished bakery product."
      />
      <PlaceholderBanner message="Server-side RBAC is active. Recipe management will be implemented in the next operational phase." />
      <UnavailableState
        phaseLabel="Planned — Next Phase"
        title="Recipe management is not active yet"
        description="This module will link each bakery product to its required per-unit raw ingredient quantities so production batches can atomically deduct raw ingredients."
      />
    </div>
  );
}

export default function RecipesPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <RecipesContent />
    </Suspense>
  );
}
