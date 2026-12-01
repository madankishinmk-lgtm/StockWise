import Link from "next/link";
import type { UserRole } from "@/types";
import { getRoleLabel } from "@/lib/auth/roles";

interface AccessDeniedStateProps {
  userRole: UserRole;
  resourceName: string;
}

export function AccessDeniedState({
  userRole,
  resourceName,
}: AccessDeniedStateProps) {
  return (
    <div className="mx-auto max-w-2xl py-8">
      <div
        role="alert"
        className="rounded-xl border border-[var(--color-border)] bg-white p-6 shadow-xs sm:p-8"
      >
        <div className="flex items-start gap-4">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--color-danger-bg)] text-[var(--color-danger)]"
            aria-hidden="true"
          >
            <svg
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
              />
            </svg>
          </div>
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center rounded-full bg-[var(--color-danger-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-danger)]">
              Access Restricted
            </span>
            <h1 className="mt-2 text-lg font-semibold text-[var(--color-text-primary)]">
              You do not have permission to access {resourceName}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--color-text-secondary)]">
              Your current role (
              <span className="font-medium text-[var(--color-text-primary)]">
                {getRoleLabel(userRole)}
              </span>
              ) is not authorized to view or manage this module. Access
              permissions are enforced on the server and database.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link
                href="/dashboard"
                className="inline-flex items-center rounded-lg bg-[var(--color-amber-600)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-amber-700)]"
              >
                Return to Dashboard
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
