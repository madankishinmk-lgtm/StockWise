import { NavIcon } from "@/components/ui/NavIcon";

interface PlaceholderBannerProps {
  message?: string;
}

export function PlaceholderBanner({
  message = "This section is a UI preview. Database connection is not yet configured.",
}: PlaceholderBannerProps) {
  return (
    <div
      className="mb-6 flex items-start gap-3 rounded-lg border border-[var(--color-amber-200)] bg-[var(--color-amber-50)] px-4 py-3"
      role="status"
      aria-label="Development notice"
    >
      <NavIcon
        name="info"
        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-amber-600)]"
        strokeWidth={2}
      />
      <div>
        <p className="text-xs font-semibold text-[var(--color-amber-800)]">
          Development Preview
        </p>
        <p className="mt-0.5 text-xs text-[var(--color-amber-700)]">{message}</p>
      </div>
    </div>
  );
}
