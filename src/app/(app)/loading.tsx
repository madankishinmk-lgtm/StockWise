import { LoadingState } from "@/components/ui/LoadingState";

export default function AppLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-2">
        <div className="h-6 w-48 animate-pulse rounded bg-[var(--color-border)]" />
        <div className="h-4 w-72 animate-pulse rounded bg-[var(--color-border-subtle)]" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <LoadingState label="Loading metric" rows={1} />
        <LoadingState label="Loading metric" rows={1} />
        <LoadingState label="Loading metric" rows={1} />
        <LoadingState label="Loading metric" rows={1} />
      </div>
      <LoadingState label="Loading module content" rows={4} />
    </div>
  );
}
