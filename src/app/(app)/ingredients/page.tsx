import { PlaceholderBanner } from "@/components/ui/PlaceholderBanner";
import { PageHeader } from "@/components/ui/PageHeader";
import { UnavailableState } from "@/components/ui/UnavailableState";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Ingredients" };

export default function IngredientsPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Ingredients"
        description="Manage raw ingredient inventory, reorder thresholds, and stock replenishment."
      />
      <PlaceholderBanner message="Ingredient CRUD and replenishment will be implemented in Phase 2 after database schema setup." />
      <UnavailableState
        phaseLabel="Planned — Phase 2"
        title="Ingredient management is not active yet"
        description="This module will allow authorized staff to manage raw ingredients, record stock replenishment, configure low-stock reorder thresholds, and view consumption history driven by production batches."
      />
    </div>
  );
}
