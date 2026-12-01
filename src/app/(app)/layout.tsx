import { Suspense } from "react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { requireActiveProfile } from "@/lib/auth/server";

async function AuthenticatedShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireActiveProfile();
  return <DashboardShell user={user}>{children}</DashboardShell>;
}

function AppShellSkeleton() {
  return (
    <div
      className="flex h-screen overflow-hidden bg-[var(--color-background)]"
      aria-busy="true"
      aria-label="Loading workspace"
    >
      <div className="hidden w-[var(--sidebar-width)] border-r border-[var(--color-border)] bg-white p-5 lg:block">
        <div className="h-8 w-36 animate-pulse rounded-lg bg-[var(--color-surface-secondary)]" />
        <div className="mt-8 space-y-3">
          <div className="h-8 w-full animate-pulse rounded-lg bg-[var(--color-surface-secondary)]" />
          <div className="h-8 w-full animate-pulse rounded-lg bg-[var(--color-surface-secondary)]" />
          <div className="h-8 w-3/4 animate-pulse rounded-lg bg-[var(--color-surface-secondary)]" />
        </div>
      </div>
      <div className="flex flex-1 flex-col">
        <div className="flex h-[var(--header-height)] items-center justify-between border-b border-[var(--color-border)] bg-white px-6">
          <div className="h-5 w-32 animate-pulse rounded bg-[var(--color-surface-secondary)]" />
          <div className="h-8 w-32 animate-pulse rounded-full bg-[var(--color-surface-secondary)]" />
        </div>
        <div className="flex-1 p-6">
          <div className="mx-auto max-w-6xl space-y-4">
            <div className="h-8 w-48 animate-pulse rounded bg-[var(--color-border)]" />
            <div className="h-32 w-full animate-pulse rounded-xl bg-white" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<AppShellSkeleton />}>
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </Suspense>
  );
}
