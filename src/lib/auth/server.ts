import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { UserRole } from "@/types";
import {
  ROUTE_PERMISSIONS,
  validateProfileRecord,
  type AuthenticatedUser,
  type ProfileRejectionReason,
  type ProtectedRoutePath,
} from "./roles";

export type AuthContextResult =
  | { status: "unconfigured" }
  | { status: "unauthenticated" }
  | {
      status: "access_denied";
      reason: ProfileRejectionReason | "profile_lookup_failed";
      authUserId: string;
    }
  | { status: "authenticated"; user: AuthenticatedUser };

export type AuthorizationErrorCode =
  | "UNCONFIGURED"
  | "UNAUTHENTICATED"
  | "PROFILE_UNAVAILABLE"
  | "FORBIDDEN";

export class AuthorizationError extends Error {
  readonly code: AuthorizationErrorCode;

  constructor(code: AuthorizationErrorCode, message: string) {
    super(message);
    this.name = "AuthorizationError";
    this.code = code;
  }
}

/**
 * Resolves the verified authenticated user and active database profile using
 * Supabase Auth (`auth.getUser()`) and `public.profiles` under RLS.
 *
 * Uses React `cache()` for single-request deduplication only (never cached
 * across requests or across users), ensuring deactivation or role changes
 * take effect immediately on the next HTTP request.
 */
export const getAuthContext = cache(async (): Promise<AuthContextResult> => {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return { status: "unconfigured" };
  }

  const {
    data: { user: authUser },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !authUser) {
    return { status: "unauthenticated" };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, role, status")
    .eq("id", authUser.id)
    .maybeSingle();

  if (profileError) {
    return {
      status: "access_denied",
      reason: "profile_lookup_failed",
      authUserId: authUser.id,
    };
  }

  const validation = validateProfileRecord(
    authUser.id,
    authUser.email,
    profile
  );

  if (!validation.ok) {
    return {
      status: "access_denied",
      reason: validation.reason,
      authUserId: authUser.id,
    };
  }

  return {
    status: "authenticated",
    user: validation.user,
  };
});

/**
 * Requires a verified Supabase Auth session (redirects to /login otherwise).
 */
export async function requireAuthenticatedUser(): Promise<{
  authUserId: string;
}> {
  const context = await getAuthContext();

  if (
    context.status === "unauthenticated" ||
    context.status === "unconfigured"
  ) {
    redirect("/login");
  }

  if (context.status === "authenticated") {
    return { authUserId: context.user.id };
  }

  return { authUserId: context.authUserId };
}

/**
 * Requires both a verified Supabase Auth user and a valid active profile in
 * `public.profiles`.
 * - Unauthenticated or unconfigured -> redirects to `/login`.
 * - Missing, inactive, or invalid profile -> redirects to `/access-unavailable`.
 */
export async function requireActiveProfile(): Promise<AuthenticatedUser> {
  const context = await getAuthContext();

  if (
    context.status === "unauthenticated" ||
    context.status === "unconfigured"
  ) {
    redirect("/login");
  }

  if (context.status === "access_denied") {
    redirect("/access-unavailable");
  }

  return context.user;
}

export type RoleCheckResult =
  | { authorized: true; user: AuthenticatedUser }
  | { authorized: false; user: AuthenticatedUser };

/**
 * Server-side route authorization check for page components.
 * Ensures authentication and active profile first (redirecting if missing),
 * then returns an explicit authorization result so pages can render a clean
 * Access Denied state without executing unauthorized queries or components.
 */
export async function requireAllowedRoles(
  allowedRoles: readonly UserRole[]
): Promise<RoleCheckResult> {
  const user = await requireActiveProfile();

  if (!allowedRoles.includes(user.role)) {
    return { authorized: false, user };
  }

  return { authorized: true, user };
}

/**
 * Enforces route permissions from the centralized `ROUTE_PERMISSIONS` matrix.
 */
export async function requireRouteAccess(
  route: ProtectedRoutePath
): Promise<RoleCheckResult> {
  return requireAllowedRoles(ROUTE_PERMISSIONS[route]);
}

/**
 * Non-redirecting server-side guard for Server Actions, Route Handlers, and
 * future service-layer entry points. Fails closed by throwing
 * `AuthorizationError` whenever authentication, active profile, or role fails.
 */
export async function assertAllowedRoles(
  allowedRoles: readonly UserRole[]
): Promise<AuthenticatedUser> {
  const context = await getAuthContext();

  if (context.status === "unconfigured") {
    throw new AuthorizationError(
      "UNCONFIGURED",
      "Authentication service is not configured."
    );
  }

  if (context.status === "unauthenticated") {
    throw new AuthorizationError(
      "UNAUTHENTICATED",
      "Authentication is required."
    );
  }

  if (context.status === "access_denied") {
    throw new AuthorizationError(
      "PROFILE_UNAVAILABLE",
      "Account does not have active application access."
    );
  }

  if (!allowedRoles.includes(context.user.role)) {
    throw new AuthorizationError(
      "FORBIDDEN",
      "You do not have permission to perform this action."
    );
  }

  return context.user;
}
