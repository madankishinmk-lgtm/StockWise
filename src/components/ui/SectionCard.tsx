import { cn } from "@/lib/utils";

interface SectionCardProps {
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  headerAction?: React.ReactNode;
  isPlaceholder?: boolean;
}

export function SectionCard({
  title,
  description,
  children,
  className,
  headerAction,
  isPlaceholder = false,
}: SectionCardProps) {
  return (
    <div
      className={cn(
        "rounded-xl border border-[var(--color-border)] bg-white shadow-sm",
        className
      )}
    >
      <div className="flex items-start justify-between border-b border-[var(--color-border)] px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">
              {title}
            </h2>
            {isPlaceholder && (
              <span className="rounded-full bg-[var(--color-amber-100)] px-2 py-0.5 text-[10px] font-medium text-[var(--color-amber-700)]">
                Preview
              </span>
            )}
          </div>
          {description && (
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              {description}
            </p>
          )}
        </div>
        {headerAction && <div className="ml-4 shrink-0">{headerAction}</div>}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}
