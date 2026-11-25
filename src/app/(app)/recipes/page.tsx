import { PlaceholderBanner } from "@/components/ui/PlaceholderBanner";
import { PageHeader } from "@/components/ui/PageHeader";
import { UnavailableState } from "@/components/ui/UnavailableState";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Recipes" };

export default function RecipesPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Recipes"
        description="Define ingredient compositions and batch yields for each bakery product."
      />
      <PlaceholderBanner message="Recipe management will be implemented in Phase 2 once ingredients and products are established." />
      <UnavailableState
        phaseLabel="Planned — Phase 2"
        title="Recipe management is not active yet"
        description="This module will link each bakery product to its required ingredient quantities and batch yields so production batches can atomically deduct raw ingredients."
      />
    </div>
  );
}
