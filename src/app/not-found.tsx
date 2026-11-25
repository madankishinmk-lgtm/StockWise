import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--color-background)] px-6 text-center">
      <div className="max-w-md rounded-xl border border-[var(--color-border)] bg-white p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-amber-600)]">
          404 — Page Not Found
        </p>
        <h1 className="mt-2 text-xl font-semibold text-[var(--color-text-primary)]">
          This StockWise page does not exist
        </h1>
        <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
          The route you requested could not be found. Return to the dashboard to
          access available StockWise modules.
        </p>
        <div className="mt-6">
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center rounded-lg bg-[var(--color-amber-600)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--color-amber-700)]"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
