import { cn } from "@/lib/utils";

interface StatCardProps {
  title: string;
  value: string;
  description?: string;
  icon?: React.ReactNode;
  variant?: "default" | "amber" | "success" | "warning" | "danger";
  isPlaceholder?: boolean;
}

const variantStyles = {
  default: {
    card: "bg-white border-[var(--color-border)]",
    icon: "bg-[var(--color-surface-secondary)] text-[var(--color-text-secondary)]",
    value: "text-[var(--color-text-primary)]",
  },
  amber: {
    card: "bg-[var(--color-amber-50)] border-[var(--color-amber-200)]",
    icon: "bg-[var(--color-amber-100)] text-[var(--color-amber-700)]",
    value: "text-[var(--color-amber-900)]",
  },
  success: {
    card: "bg-[var(--color-success-bg)] border-green-200",
    icon: "bg-green-100 text-green-700",
    value: "text-green-900",
  },
  warning: {
    card: "bg-[var(--color-warning-bg)] border-yellow-200",
    icon: "bg-yellow-100 text-yellow-700",
    value: "text-yellow-900",
  },
  danger: {
    card: "bg-[var(--color-danger-bg)] border-red-200",
    icon: "bg-red-100 text-red-700",
    value: "text-red-900",
  },
};

export function StatCard({
  title,
  value,
  description,
  icon,
  variant = "default",
  isPlaceholder = false,
}: StatCardProps) {
  const styles = variantStyles[variant];

  return (
    <div
      className={cn(
        "flex h-full flex-col justify-between rounded-xl border p-5 shadow-sm",
        styles.card,
        isPlaceholder && "opacity-90"
      )}
    >
      <div className="flex items-start gap-3.5">
        {icon && (
          <div
            className={cn("shrink-0 rounded-lg p-2.5", styles.icon)}
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
            <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-muted)]">
              {title}
            </p>
            {isPlaceholder && (
              <span className="shrink-0 rounded-full bg-[var(--color-amber-100)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-amber-800)]">
                Preview
              </span>
            )}
          </div>
          <p className={cn("mt-2 text-2xl font-bold leading-none", styles.value)}>
            {value}
          </p>
          {description && (
            <p className="mt-2 text-xs leading-relaxed text-[var(--color-text-muted)]">
              {description}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
