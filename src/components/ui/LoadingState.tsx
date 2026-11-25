import { cn } from "@/lib/utils";

interface LoadingStateProps {
  label?: string;
  rows?: number;
  className?: string;
}

/**
 * Reusable loading skeleton component for cards, tables, and page sections.
 */
export function LoadingState({
  label = "Loading data...",
  rows = 3,
  className,
}: LoadingStateProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-[var(--color-border)] bg-white p-5",
        className
      )}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <div className="mb-4 flex items-center gap-3">
        <div className="h-4 w-36 animate-pulse rounded bg-[var(--color-border)]" />
        <div className="ml-auto h-4 w-16 animate-pulse rounded bg-[var(--color-border-subtle)]" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, index) => (
          <div
            key={index}
            className="h-10 w-full animate-pulse rounded-lg bg-[var(--color-surface-secondary)]"
          />
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
