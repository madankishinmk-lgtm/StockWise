/**
 * StockWise — Pure RBAC, Route Permissions, Profile & Login Validation
 *
 * Framework-free, deterministic authorization and validation rules shared
 * across server guards, proxy routing, UI filtering, and automated tests.
 * Never trusts client-supplied roles or metadata.
 */

import type { AccountStatus, NavGroup, UserRole } from "@/types";

// ─────────────────────────────────────────────
// Standardized Roles & Account Statuses
// ─────────────────────────────────────────────

export const VALID_USER_ROLES = [
  "owner",
  "production_staff",
  "cashier",
] as const satisfies readonly UserRole[];

export const VALID_ACCOUNT_STATUSES = [
  "active",
  "inactive",
] as const satisfies readonly AccountStatus[];

export const ROLE_LABELS: Record<UserRole, string> = {
  owner: "Owner / Administrator",
  production_staff: "Production Staff",
  cashier: "Cashier",
};

export function isValidUserRole(value: unknown): value is UserRole {
  return (
    typeof value === "string" &&
    (VALID_USER_ROLES as readonly string[]).includes(value)
  );
}

export function isValidAccountStatus(value: unknown): value is AccountStatus {
  return (
    typeof value === "string" &&
    (VALID_ACCOUNT_STATUSES as readonly string[]).includes(value)
  );
}

export function getRoleLabel(role: UserRole): string {
  return ROLE_LABELS[role];
}

export function getInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);

  if (parts.length === 0) return "SW";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

// ─────────────────────────────────────────────
// Protected Routes & Role Access Matrix
// ─────────────────────────────────────────────

export const ROUTE_PERMISSIONS = {
  "/dashboard": ["owner", "production_staff", "cashier"],
  "/ingredients": ["owner", "production_staff"],
  "/products": ["owner", "production_staff", "cashier"],
  "/recipes": ["owner", "production_staff"],
  "/production": ["owner", "production_staff"],
  "/sales": ["owner", "cashier"],
  "/reports": ["owner"],
  "/users": ["owner"],
} as const satisfies Record<string, readonly UserRole[]>;

export type ProtectedRoutePath = keyof typeof ROUTE_PERMISSIONS;

export const PROTECTED_ROUTE_PREFIXES = Object.keys(
  ROUTE_PERMISSIONS
) as ProtectedRoutePath[];

export function isProtectedPath(pathname: string): boolean {
  const normalized = normalizePathname(pathname);
  return PROTECTED_ROUTE_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

function normalizePathname(pathname: string): string {
  if (!pathname.startsWith("/")) return "";
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

/**
 * Checks whether a role is authorized for a protected application route.
 * Fails closed for unknown roles, non-strings, and unmapped routes.
 */
export function canAccessRoute(role: unknown, pathname: string): boolean {
  if (!isValidUserRole(role)) {
    return false;
  }

  const normalized = normalizePathname(pathname);
  const matchedPrefix = PROTECTED_ROUTE_PREFIXES.find(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );

  if (!matchedPrefix) {
    return false;
  }

  const allowedRoles: readonly UserRole[] = ROUTE_PERMISSIONS[matchedPrefix];
  return allowedRoles.includes(role);
}

/**
 * Only active owners are authorized to view financial costing, COGS,
 * inventory valuation, or estimated gross profit data.
 */
export function canViewFinancialData(role: unknown): boolean {
  return isValidUserRole(role) && role === "owner";
}

/**
 * Filters sidebar navigation groups to items authorized for the given role.
 * UI filtering is strictly a usability aid — server-side authorization and
 * PostgreSQL RLS enforce actual access control.
 */
export function filterNavigationForRole(
  groups: NavGroup[],
  role: unknown
): NavGroup[] {
  if (!isValidUserRole(role)) {
    return [];
  }

  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          canAccessRoute(role, item.href) &&
          (!item.allowedRoles || item.allowedRoles.includes(role))
      ),
    }))
    .filter((group) => group.items.length > 0);
}

// ─────────────────────────────────────────────
// Open-Redirect Protection
// ─────────────────────────────────────────────

/**
 * Validates a post-login redirect target and rejects external URLs,
 * protocol-relative URLs, backslash tricks, control characters, and
 * non-application paths. Always returns a safe internal route.
 */
export function sanitizeRedirectPath(
  candidate: string | null | undefined,
  fallback: ProtectedRoutePath = "/dashboard"
): string {
  if (!candidate || typeof candidate !== "string") {
    return fallback;
  }

  const trimmed = candidate.trim();

  // Reject empty, non-root-relative, protocol-relative, backslash, or control chars
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(trimmed) ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
  ) {
    return fallback;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, "http://stockwise.local");
  } catch {
    return fallback;
  }

  // Ensure origin was not altered by unusual URL syntax
  if (parsed.origin !== "http://stockwise.local") {
    return fallback;
  }

  // Prevent redirect loops back to auth routes
  if (
    parsed.pathname === "/login" ||
    parsed.pathname.startsWith("/login/") ||
    parsed.pathname === "/access-unavailable" ||
    parsed.pathname.startsWith("/access-unavailable/")
  ) {
    return fallback;
  }

  // Allow only known protected application route prefixes
  if (!isProtectedPath(parsed.pathname)) {
    return fallback;
  }

  return `${parsed.pathname}${parsed.search}`;
}

// ─────────────────────────────────────────────
// Login Input Validation
// ─────────────────────────────────────────────

export interface LoginValidationResult {
  valid: boolean;
  email: string;
  password: string;
  fieldErrors: {
    email?: string;
    password?: string;
  };
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLoginInput(
  rawEmail: unknown,
  rawPassword: unknown
): LoginValidationResult {
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
  const password = typeof rawPassword === "string" ? rawPassword : "";
  const fieldErrors: { email?: string; password?: string } = {};

  if (!email) {
    fieldErrors.email = "Email address is required.";
  } else if (email.length > 254 || !SIMPLE_EMAIL_REGEX.test(email)) {
    fieldErrors.email = "Enter a valid email address.";
  }

  if (!password || password.trim().length === 0) {
    fieldErrors.password = "Password is required.";
  } else if (password.length > 1024) {
    fieldErrors.password = "Password exceeds maximum allowed length.";
  }

  return {
    valid: Object.keys(fieldErrors).length === 0,
    email,
    password,
    fieldErrors,
  };
}

// ─────────────────────────────────────────────
// Authenticated User Context & Profile Validation
// ─────────────────────────────────────────────

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  status: "active";
}

export type ProfileRejectionReason =
  | "missing_profile"
  | "inactive_account"
  | "invalid_role"
  | "invalid_status"
  | "id_mismatch"
  | "invalid_profile_data";

export type ProfileValidationResult =
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; reason: ProfileRejectionReason };

export interface RawProfileRecord {
  id: unknown;
  full_name: unknown;
  role: unknown;
  status: unknown;
}

/**
 * Validates a database profile row against the verified Supabase Auth user.
 * Strictly enforces:
 * - Existing profile row
 * - Matching user ID
 * - Valid role enum (`owner` | `production_staff` | `cashier`)
 * - Active account status (`status === "active"`)
 * - Non-empty full_name
 *
 * Fails closed with a specific internal rejection reason; never assigns a
 * default role or trusts client-supplied metadata.
 */
export function validateProfileRecord(
  authUserId: string,
  authEmail: string | null | undefined,
  profile: RawProfileRecord | null | undefined
): ProfileValidationResult {
  if (!profile || typeof profile !== "object") {
    return { ok: false, reason: "missing_profile" };
  }

  if (typeof profile.id !== "string" || profile.id !== authUserId) {
    return { ok: false, reason: "id_mismatch" };
  }

  if (!isValidAccountStatus(profile.status)) {
    return { ok: false, reason: "invalid_status" };
  }

  if (profile.status !== "active") {
    return { ok: false, reason: "inactive_account" };
  }

  if (!isValidUserRole(profile.role)) {
    return { ok: false, reason: "invalid_role" };
  }

  if (
    typeof profile.full_name !== "string" ||
    profile.full_name.trim().length === 0
  ) {
    return { ok: false, reason: "invalid_profile_data" };
  }

  return {
    ok: true,
    user: {
      id: profile.id,
      email: typeof authEmail === "string" ? authEmail : "",
      fullName: profile.full_name.trim(),
      role: profile.role,
      status: "active",
    },
  };
}
