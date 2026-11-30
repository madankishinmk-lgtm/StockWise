/**
 * StockWise — Supabase Public Environment Configuration (Phase 2B Hardened)
 *
 * Reads ONLY public Supabase environment variables (`NEXT_PUBLIC_SUPABASE_URL`
 * and `NEXT_PUBLIC_SUPABASE_ANON_KEY`). Never reads or exposes
 * `SUPABASE_SERVICE_ROLE_KEY`.
 *
 * IMPORTANT SECURITY NOTE:
 *   Public `NEXT_PUBLIC_*` variables are bundled into browser JavaScript and
 *   MUST NEVER contain private credentials regardless of runtime checks.
 *   The key-format inspection below is strictly a defensive misconfiguration
 *   guard — NOT cryptographic JWT verification.
 *
 * Safe during builds and CI runs without live credentials: returns
 * `isConfigured: false` rather than throwing or fabricating sessions.
 */

export type SupabaseEnvRejectionReason =
  | "missing"
  | "invalid_url"
  | "privileged_key";

export interface SupabaseEnvConfig {
  url: string | null;
  anonKey: string | null;
  isConfigured: boolean;
  rejectionReason: SupabaseEnvRejectionReason | null;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isPlaceholderValue(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return (
    normalized.length === 0 ||
    normalized.includes("your-supabase") ||
    normalized.includes("example.supabase") ||
    normalized === "placeholder"
  );
}

function decodeBase64UrlToUtf8(segment: string): string | null {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const paddingLength = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(paddingLength);

  try {
    if (typeof Buffer !== "undefined") {
      return Buffer.from(padded, "base64").toString("utf8");
    }
    if (typeof atob === "function") {
      return atob(padded);
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Defensive inspection rejecting known Supabase secret-key formats and legacy
 * JWTs carrying privileged roles (e.g. `service_role`) in public env vars.
 *
 * This does NOT cryptographically verify JWT signatures; it only prevents
 * obvious accidental leakage of privileged keys into public client config.
 */
export function isPrivilegedOrSecretSupabaseKey(rawKey: string): boolean {
  const key = rawKey.trim();
  const lower = key.toLowerCase();

  // Reject modern Supabase secret keys and CLI personal access tokens
  if (
    lower.startsWith("sb_secret_") ||
    lower.startsWith("sbp_") ||
    lower.startsWith("service_role_")
  ) {
    return true;
  }

  // Allow modern Supabase public publishable keys explicitly
  if (lower.startsWith("sb_publishable_")) {
    return false;
  }

  // Inspect legacy 3-part JWT payload defensively (non-cryptographic)
  const parts = key.split(".");
  if (parts.length === 3 && parts[0].length > 0 && parts[1].length > 0) {
    const decodedPayload = decodeBase64UrlToUtf8(parts[1]);
    if (!decodedPayload) {
      return false;
    }

    try {
      const payload = JSON.parse(decodedPayload) as Record<string, unknown>;
      const role = payload.role;
      if (typeof role === "string") {
        const normalizedRole = role.trim().toLowerCase();
        // Only legacy `anon` JWTs are acceptable as public keys
        if (normalizedRole !== "anon") {
          return true;
        }
      }
    } catch {
      // Non-JSON payload; do not assume privileged
    }
  }

  return false;
}

/**
 * Reads public Supabase environment variables using static Next.js-compatible
 * `process.env.NEXT_PUBLIC_*` access when no test override object is passed.
 *
 * Missing, placeholder, malformed, or privileged-key configurations yield
 * `isConfigured: false` so callers fail closed without fabricating sessions.
 */
export function getSupabaseEnv(
  envOverride?: Record<string, string | undefined>
): SupabaseEnvConfig {
  // Static literal accesses are required so Next.js inlines NEXT_PUBLIC_* values
  // into client bundles while still allowing dependency injection in unit tests.
  const rawUrl = (
    envOverride !== undefined
      ? envOverride.NEXT_PUBLIC_SUPABASE_URL
      : process.env.NEXT_PUBLIC_SUPABASE_URL
  )?.trim() ?? "";

  const rawAnonKey = (
    envOverride !== undefined
      ? envOverride.NEXT_PUBLIC_SUPABASE_ANON_KEY
      : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim() ?? "";

  if (isPlaceholderValue(rawUrl) || isPlaceholderValue(rawAnonKey)) {
    return {
      url: null,
      anonKey: null,
      isConfigured: false,
      rejectionReason: "missing",
    };
  }

  if (!isValidHttpUrl(rawUrl)) {
    return {
      url: null,
      anonKey: null,
      isConfigured: false,
      rejectionReason: "invalid_url",
    };
  }

  if (isPrivilegedOrSecretSupabaseKey(rawAnonKey)) {
    return {
      url: null,
      anonKey: null,
      isConfigured: false,
      rejectionReason: "privileged_key",
    };
  }

  return {
    url: rawUrl,
    anonKey: rawAnonKey,
    isConfigured: true,
    rejectionReason: null,
  };
}
