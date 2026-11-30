"use client";

import { useActionState, useState } from "react";
import { signInAction, type LoginFormState } from "@/app/actions/auth";

interface LoginFormProps {
  nextPath: string;
  isConfigured: boolean;
}

const INITIAL_STATE: LoginFormState = {
  error: null,
  fieldErrors: {},
};

export function LoginForm({ nextPath, isConfigured }: LoginFormProps) {
  const [state, formAction, isPending] = useActionState(
    signInAction,
    INITIAL_STATE
  );
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={nextPath} />

      {!isConfigured && (
        <div
          role="status"
          className="rounded-lg border border-[var(--color-amber-200)] bg-[var(--color-amber-50)] px-3.5 py-3 text-xs leading-relaxed text-[var(--color-amber-900)]"
        >
          Authentication is not configured in this environment. Set valid
          Supabase public environment variables in{" "}
          <code className="font-mono font-semibold">.env.local</code> to sign
          in.
        </div>
      )}

      {state.error && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-lg border border-red-200 bg-[var(--color-danger-bg)] px-3.5 py-3 text-sm font-medium text-[var(--color-danger)]"
        >
          {state.error}
        </div>
      )}

      <div>
        <label
          htmlFor="login-email"
          className="block text-sm font-medium text-[var(--color-text-primary)]"
        >
          Email address
        </label>
        <input
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          disabled={isPending}
          placeholder="staff@bakery.example"
          aria-invalid={Boolean(state.fieldErrors.email)}
          aria-describedby={
            state.fieldErrors.email ? "login-email-error" : undefined
          }
          className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:cursor-not-allowed disabled:bg-[var(--color-surface-secondary)] disabled:opacity-70"
        />
        {state.fieldErrors.email && (
          <p
            id="login-email-error"
            role="alert"
            className="mt-1.5 text-xs font-medium text-[var(--color-danger)]"
          >
            {state.fieldErrors.email}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="login-password"
          className="block text-sm font-medium text-[var(--color-text-primary)]"
        >
          Password
        </label>
        <div className="relative mt-1.5">
          <input
            id="login-password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            disabled={isPending}
            placeholder="Enter your password"
            aria-invalid={Boolean(state.fieldErrors.password)}
            aria-describedby={
              state.fieldErrors.password ? "login-password-error" : undefined
            }
            className="block w-full rounded-lg border border-[var(--color-border)] bg-white py-2.5 pl-3.5 pr-16 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:cursor-not-allowed disabled:bg-[var(--color-surface-secondary)] disabled:opacity-70"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            disabled={isPending}
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md px-2 py-1 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
        {state.fieldErrors.password && (
          <p
            id="login-password-error"
            role="alert"
            className="mt-1.5 text-xs font-medium text-[var(--color-danger)]"
          >
            {state.fieldErrors.password}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={isPending}
        aria-busy={isPending}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--color-amber-600)] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[var(--color-amber-700)] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending && (
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white"
            aria-hidden="true"
          />
        )}
        {isPending ? "Signing in..." : "Sign in"}
      </button>
    </form>
  );
}
