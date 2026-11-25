import { PlaceholderBanner } from "@/components/ui/PlaceholderBanner";
import { PageHeader } from "@/components/ui/PageHeader";
import { UnavailableState } from "@/components/ui/UnavailableState";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Reports"
        description="Revenue, recorded COGS, estimated gross profit, and stock movement summaries."
      />
      <PlaceholderBanner message="Financial reporting with Recharts will be implemented in Phase 4. Restricted to Owner / Administrator role." />
      <UnavailableState
        phaseLabel="Planned — Phase 4"
        title="Financial & stock reports are not active yet"
        description="This module will present revenue, COGS, estimated gross profit (revenue minus recorded COGS, excluding operating expenses), and full stock movement history."
      />
    </div>
  );
}
