import { Suspense } from "react";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getAuthContext } from "@/lib/auth/server";
import { sanitizeRedirectPath } from "@/lib/auth/roles";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata: Metadata = {
  title: "Sign In",
};

interface LoginPageProps {
  searchParams: Promise<{ next?: string | string[] }>;
}

async function LoginContent({ searchParams }: LoginPageProps) {
  const [context, resolvedSearchParams] = await Promise.all([
    getAuthContext(),
    searchParams,
  ]);

  const rawNext = Array.isArray(resolvedSearchParams.next)
    ? resolvedSearchParams.next[0]
    : resolvedSearchParams.next;
  const safeNext = sanitizeRedirectPath(rawNext, "/dashboard");

  if (context.status === "authenticated") {
    redirect(safeNext);
  }

  if (context.status === "access_denied") {
    redirect("/access-unavailable");
  }

  return (
    <LoginForm
      nextPath={safeNext}
      isConfigured={context.status !== "unconfigured"}
    />
  );
}

function LoginFormSkeleton() {
  return (
    <div className="space-y-5 animate-pulse" aria-busy="true">
      <div className="space-y-2">
        <div className="h-4 w-24 rounded bg-[var(--color-border)]" />
        <div className="h-10 w-full rounded-lg bg-[var(--color-surface-secondary)]" />
      </div>
      <div className="space-y-2">
        <div className="h-4 w-20 rounded bg-[var(--color-border)]" />
        <div className="h-10 w-full rounded-lg bg-[var(--color-surface-secondary)]" />
      </div>
      <div className="h-10 w-full rounded-lg bg-[var(--color-amber-100)]" />
    </div>
  );
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  return (
    <div className="flex min-h-screen flex-col justify-center bg-[var(--color-background)] px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        {/* StockWise Brand Header */}
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--color-amber-500)] shadow-xs">
            <span className="text-lg font-bold text-white" aria-hidden="true">
              SW
            </span>
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-[var(--color-text-primary)]">
            StockWise
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            Bakery Inventory &amp; Sales Management System
          </p>
        </div>

        {/* Sign-In Card */}
        <div className="rounded-2xl border border-[var(--color-border)] bg-white p-6 shadow-xs sm:p-8">
          <div className="mb-6">
            <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">
              Staff Sign In
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--color-text-muted)]">
              Sign in with your assigned bakery staff account. Public
              registration is disabled.
            </p>
          </div>

          <Suspense fallback={<LoginFormSkeleton />}>
            <LoginContent searchParams={searchParams} />
          </Suspense>
        </div>

        <p className="mt-6 text-center text-xs text-[var(--color-text-muted)]">
          Need an account or role update? Contact your bakery Owner /
          Administrator.
        </p>
      </div>
    </div>
  );
}
