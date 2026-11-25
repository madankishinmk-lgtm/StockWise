import { StatCard } from "@/components/ui/StatCard";
import { SectionCard } from "@/components/ui/SectionCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { PlaceholderBanner } from "@/components/ui/PlaceholderBanner";
import { Badge } from "@/components/ui/Badge";
import { PageHeader } from "@/components/ui/PageHeader";
import { NavIcon } from "@/components/ui/NavIcon";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Dashboard",
};

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Dashboard"
        description="Operational preview for single-location bakery inventory, production, and sales."
        action={
          <Badge variant="amber" size="md">
            Demo Preview
          </Badge>
        }
      />

      <PlaceholderBanner message="This dashboard is a structural UI preview. No database is connected yet, and no simulated business performance figures are displayed." />

      {/* ── Metric Cards ─────────────────────── */}
      <section aria-label="Key financial and operational metrics">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            title="Revenue"
            value="—"
            description="Total sales revenue (awaiting database)"
            icon={<NavIcon name="revenue" className="h-5 w-5" />}
            variant="amber"
            isPlaceholder
          />
          <StatCard
            title="Estimated Gross Profit"
            value="—"
            description="Revenue minus recorded COGS (excludes operating expenses)"
            icon={<NavIcon name="profit" className="h-5 w-5" />}
            variant="default"
            isPlaceholder
          />
          <StatCard
            title="Low-Stock Ingredients"
            value="—"
            description="Ingredients at or below reorder threshold"
            icon={<NavIcon name="alert" className="h-5 w-5" />}
            variant="default"
            isPlaceholder
          />
          <StatCard
            title="Sales Transactions"
            value="—"
            description="Completed POS records (awaiting database)"
            icon={<NavIcon name="recipes" className="h-5 w-5" />}
            variant="default"
            isPlaceholder
          />
        </div>
      </section>

      {/* ── Low-Stock & Finished Products ────── */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Low-Stock Ingredients */}
        <SectionCard
          title="Low-Stock Ingredients"
          description="Raw ingredients at or below reorder threshold"
          isPlaceholder
          headerAction={
            <Badge variant="warning" size="sm">
              No DB Connected
            </Badge>
          }
        >
          <EmptyState
            title="No ingredient records yet"
            description="Ingredient stock levels and reorder alerts will appear here once Supabase PostgreSQL and the Ingredients module are connected in Phase 2."
            icon={<NavIcon name="alert" className="h-10 w-10" strokeWidth={1.25} />}
          />
        </SectionCard>

        {/* Finished-Product Stock */}
        <SectionCard
          title="Finished-Product Stock"
          description="Available baked goods inventory separate from raw ingredients"
          isPlaceholder
          headerAction={
            <Badge variant="warning" size="sm">
              No DB Connected
            </Badge>
          }
        >
          <EmptyState
            title="No finished-product stock yet"
            description="Finished-product counts will appear here once products, recipes, and production batch recording are implemented."
            icon={<NavIcon name="box" className="h-10 w-10" strokeWidth={1.25} />}
          />
        </SectionCard>
      </div>

      {/* ── Recent Transactions ───────────────── */}
      <SectionCard
        title="Recent Transactions"
        description="Latest recorded sales transactions — most recent first"
        isPlaceholder
        headerAction={
          <Badge variant="warning" size="sm">
            No DB Connected
          </Badge>
        }
      >
        <EmptyState
          title="No transactions recorded"
          description="Completed sales transactions with preserved historical prices and COGS will appear here once the Sales/POS module is built."
          icon={<NavIcon name="recipes" className="h-10 w-10" strokeWidth={1.25} />}
        />
      </SectionCard>

      {/* ── Phase notice ────────────────────── */}
      <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-secondary)] p-4">
        <p className="text-xs font-semibold text-[var(--color-text-secondary)]">
          Phase 1 Status — Foundation &amp; UI Shell
        </p>
        <p className="mt-1 text-xs leading-relaxed text-[var(--color-text-muted)]">
          Layout, navigation, reusable UI states, and technical documentation are
          established. Database tables, authentication, and transactional workflows
          are intentionally deferred to Phase 2 and beyond.
        </p>
      </div>
    </div>
  );
}
