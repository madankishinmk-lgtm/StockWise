import { Suspense } from "react";
import type { Metadata } from "next";
import { PlaceholderBanner } from "@/components/ui/PlaceholderBanner";
import { PageHeader } from "@/components/ui/PageHeader";
import { UnavailableState } from "@/components/ui/UnavailableState";
import { LoadingState } from "@/components/ui/LoadingState";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { requireRouteAccess } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Sales" };

async function SalesContent() {
  const access = await requireRouteAccess("/sales");

  if (!access.authorized) {
    return (
      <AccessDeniedState userRole={access.user.role} resourceName="Sales" />
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Sales"
        description="Record POS sales transactions and inspect authorized sales history."
      />
      <PlaceholderBanner message="Server-side RBAC is active. POS and sales transactions will be implemented in Phase 3. Sales deduct finished-product stock only — never raw ingredients." />
      <UnavailableState
        phaseLabel="Planned — Phase 3"
        title="Sales / POS is not active yet"
        description="This module will enable cashiers and owners to record sales transactions atomically, deduct finished-product inventory without allowing negative stock, and preserve historical prices and COGS per sale."
      />
    </div>
  );
}

export default function SalesPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <SalesContent />
    </Suspense>
  );
}
