import { PlaceholderBanner } from "@/components/ui/PlaceholderBanner";
import { PageHeader } from "@/components/ui/PageHeader";
import { UnavailableState } from "@/components/ui/UnavailableState";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Production" };

export default function ProductionPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Production"
        description="Record production batches to deduct raw ingredients and increase finished-product stock."
      />
      <PlaceholderBanner message="Atomic production recording will be implemented in Phase 3 after inventory and recipe tables are ready." />
      <UnavailableState
        phaseLabel="Planned — Phase 3"
        title="Production recording is not active yet"
        description="This module will let production staff record completed batches. Each batch will atomically deduct ingredients, increment finished-product stock, preserve production cost, and prevent negative inventory."
      />
    </div>
  );
}
