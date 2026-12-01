"use client";

import { useActionState } from "react";
import { signOutAction, type SignOutState } from "@/app/actions/auth";
import { cn } from "@/lib/utils";

interface SignOutButtonProps {
  label?: string;
  pendingLabel?: string;
  retryLabel?: string;
  variant?: "header" | "primary";
  className?: string;
}

const INITIAL_STATE: SignOutState = {
  error: null,
};

export function SignOutButton({
  label = "Sign out",
  pendingLabel = "Signing out...",
  retryLabel = "Retry sign out",
  variant = "header",
  className,
}: SignOutButtonProps) {
  const [state, formAction, isPending] = useActionState(
    signOutAction,
    INITIAL_STATE
  );

  const buttonText = isPending
    ? pendingLabel
    : state.error
      ? retryLabel
      : label;

  return (
    <div
      className={cn(
        variant === "header"
          ? "relative flex items-center gap-2"
          : "flex flex-col items-start gap-2.5"
      )}
    >
      <form action={formAction} className={variant === "primary" ? "w-full sm:w-auto" : undefined}>
        <button
          type="submit"
          disabled={isPending}
          aria-busy={isPending}
          aria-describedby={state.error ? "signout-error-message" : undefined}
          className={cn(
            variant === "primary"
              ? "inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--color-amber-600)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-amber-700)] disabled:cursor-not-allowed disabled:opacity-60"
              : "inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-secondary)] hover:text-[var(--color-text-primary)] disabled:cursor-not-allowed disabled:opacity-60",
            state.error &&
              variant === "header" &&
              "border-red-300 text-[var(--color-danger)] hover:bg-[var(--color-danger-bg)]",
            className
          )}
        >
          {buttonText}
        </button>
      </form>

      {state.error && (
        <p
          id="signout-error-message"
          role="alert"
          aria-live="assertive"
          className={cn(
            variant === "header"
              ? "absolute right-0 top-full z-20 mt-2 w-64 rounded-lg border border-red-200 bg-[var(--color-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--color-danger)] shadow-sm"
              : "rounded-lg border border-red-200 bg-[var(--color-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--color-danger)]"
          )}
        >
          {state.error}
        </p>
      )}
    </div>
  );
}
