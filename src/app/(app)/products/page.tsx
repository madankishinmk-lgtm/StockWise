import { PlaceholderBanner } from "@/components/ui/PlaceholderBanner";
import { PageHeader } from "@/components/ui/PageHeader";
import { UnavailableState } from "@/components/ui/UnavailableState";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Products" };

export default function ProductsPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Products"
        description="Manage finished bakery products, selling prices, and finished-product stock."
      />
      <PlaceholderBanner message="Product management will be implemented in Phase 2 after database schema setup." />
      <UnavailableState
        phaseLabel="Planned — Phase 2"
        title="Product management is not active yet"
        description="This module will allow owners to define bakery products, configure selling prices, and monitor finished-product stock levels separately from raw ingredient inventory."
      />
    </div>
  );
}
