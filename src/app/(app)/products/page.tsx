import { Suspense } from "react";
import type { Metadata } from "next";
import { PlaceholderBanner } from "@/components/ui/PlaceholderBanner";
import { PageHeader } from "@/components/ui/PageHeader";
import { UnavailableState } from "@/components/ui/UnavailableState";
import { LoadingState } from "@/components/ui/LoadingState";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { requireRouteAccess } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Products" };

async function ProductsContent() {
  const access = await requireRouteAccess("/products");

  if (!access.authorized) {
    return (
      <AccessDeniedState userRole={access.user.role} resourceName="Products" />
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Products"
        description="Manage finished bakery products, selling prices, and finished-product stock."
      />
      <PlaceholderBanner message="Server-side RBAC is active. Product management will be implemented in the next operational phase." />
      <UnavailableState
        phaseLabel="Planned — Next Phase"
        title="Product management is not active yet"
        description="This module will allow owners to define bakery products and IDR selling prices while allowing authorized staff to monitor finished-product availability separately from raw ingredients."
      />
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <ProductsContent />
    </Suspense>
  );
}
