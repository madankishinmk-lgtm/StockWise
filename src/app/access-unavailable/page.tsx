import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getAuthContext } from "@/lib/auth/server";
import { SignOutButton } from "@/components/auth/SignOutButton";

export const metadata: Metadata = {
  title: "Account Access Unavailable",
};

async function AccessUnavailableContent() {
  const context = await getAuthContext();

  if (context.status === "authenticated") {
    redirect("/dashboard");
  }

  const hasActiveSession = context.status === "access_denied";

  return (
    <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
      {hasActiveSession ? (
        <SignOutButton
          label="Sign out and return to Sign In"
          pendingLabel="Signing out..."
          variant="primary"
          className="w-full sm:w-auto"
        />
      ) : (
        <Link
          href="/login"
          className="inline-flex w-full items-center justify-center rounded-lg bg-[var(--color-amber-600)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-amber-700)] sm:w-auto"
        >
          Return to Sign In
        </Link>
      )}
    </div>
  );
}

export default function AccessUnavailablePage() {
  return (
    <div className="flex min-h-screen flex-col justify-center bg-[var(--color-background)] px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--color-amber-500)] shadow-xs">
            <span className="text-lg font-bold text-white" aria-hidden="true">
              SW
            </span>
          </div>
          <p className="mt-3 text-sm font-semibold text-[var(--color-text-primary)]">
            StockWise
          </p>
        </div>

        <div
          role="alert"
          className="rounded-2xl border border-[var(--color-border)] bg-white p-6 shadow-xs sm:p-8"
        >
          <span className="inline-flex items-center rounded-full bg-[var(--color-warning-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-warning)]">
            Account Access Restricted
          </span>
          <h1 className="mt-3 text-lg font-semibold text-[var(--color-text-primary)]">
            Your account cannot access StockWise right now
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--color-text-secondary)]">
            Your sign-in succeeded, but no active StockWise staff profile is
            currently available for this account. Your profile may be inactive
            or not yet provisioned by the bakery Owner / Administrator.
          </p>
          <p className="mt-3 text-xs leading-relaxed text-[var(--color-text-muted)]">
            For security, StockWise does not assign default roles automatically.
            Please contact your bakery administrator to verify your account
            status and assigned role.
          </p>

          <Suspense
            fallback={
              <div className="mt-6 h-10 w-48 animate-pulse rounded-lg bg-[var(--color-surface-secondary)]" />
            }
          >
            <AccessUnavailableContent />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
