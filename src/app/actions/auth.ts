"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  sanitizeRedirectPath,
  validateLoginInput,
  validateProfileRecord,
} from "@/lib/auth/roles";

export interface LoginFormState {
  error: string | null;
  fieldErrors: {
    email?: string;
    password?: string;
  };
}

export interface SignOutState {
  error: string | null;
}

/**
 * Server Action for email/password authentication via Supabase Auth.
 * - Validates inputs on the server.
 * - Uses generic error messages so account existence is never disclosed.
 * - Verifies active database profile in `public.profiles` before granting entry.
 * - Sanitizes redirect targets to prevent open redirects.
 */
export async function signInAction(
  _prevState: LoginFormState,
  formData: FormData
): Promise<LoginFormState> {
  const rawEmail = formData.get("email");
  const rawPassword = formData.get("password");
  const rawNext = formData.get("next");

  const validation = validateLoginInput(rawEmail, rawPassword);
  if (!validation.valid) {
    return {
      error: null,
      fieldErrors: validation.fieldErrors,
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      error:
        "Authentication service is currently unavailable. Please verify system configuration or contact your administrator.",
      fieldErrors: {},
    };
  }

  const { data: signInData, error: signInError } =
    await supabase.auth.signInWithPassword({
      email: validation.email,
      password: validation.password,
    });

  if (signInError || !signInData.user) {
    // Deliberately generic: never disclose whether the email exists.
    return {
      error: "Invalid email or password.",
      fieldErrors: {},
    };
  }

  // Verify the authenticated user's profile under RLS (never using service_role)
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, role, status")
    .eq("id", signInData.user.id)
    .maybeSingle();

  if (profileError) {
    redirect("/access-unavailable");
  }

  const profileCheck = validateProfileRecord(
    signInData.user.id,
    signInData.user.email,
    profile
  );

  if (!profileCheck.ok) {
    redirect("/access-unavailable");
  }

  const safeNext = sanitizeRedirectPath(
    typeof rawNext === "string" ? rawNext : null,
    "/dashboard"
  );

  redirect(safeNext);
}

/**
 * Server Action to sign out the current browser session via Supabase Auth.
 *
 * Uses `{ scope: "local" }` so signing out terminates the current terminal's
 * session and clears its auth cookies without disrupting unrelated active
 * sessions on other bakery devices.
 *
 * Checks the returned error: if sign-out fails or Supabase is unconfigured,
 * returns a safe error state so the UI displays an accessible retry prompt
 * instead of falsely redirecting or triggering redirect loops.
 */
export async function signOutAction(
  _prevState: SignOutState = { error: null }
): Promise<SignOutState> {
  void _prevState;

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      error: "Unable to sign out right now because authentication is unavailable.",
    };
  }

  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) {
    return {
      error: "Sign-out failed. Please retry to clear your session.",
    };
  }

  redirect("/login");
}
