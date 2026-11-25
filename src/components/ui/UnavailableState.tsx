import { cn } from "@/lib/utils";
import { NavIcon } from "@/components/ui/NavIcon";

interface UnavailableStateProps {
  title?: string;
  description?: string;
  phaseLabel?: string;
  action?: React.ReactNode;
  className?: string;
}

/**
 * Consistent state displayed when a module or data source is unavailable
 * (e.g., awaiting database configuration or planned for a later phase).
 */
export function UnavailableState({
  title = "Service currently unavailable",
  description = "This feature requires a connected backend service and is not active yet.",
  phaseLabel,
  action,
  className,
}: UnavailableStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-xl border border-[var(--color-border)] bg-white px-6 py-12 text-center shadow-sm",
        className
      )}
      role="status"
      aria-live="polite"
    >
      <div
        className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-amber-50)] text-[var(--color-amber-600)]"
        aria-hidden="true"
      >
        <NavIcon name="info" className="h-6 w-6" />
      </div>
      {phaseLabel && (
        <span className="mb-2 rounded-full bg-[var(--color-amber-100)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--color-amber-800)]">
          {phaseLabel}
        </span>
      )}
      <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
        {title}
      </h2>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--color-text-secondary)]">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
