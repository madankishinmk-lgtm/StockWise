/**
 * StockWise — Supabase Configuration Scaffolding (Phase 2)
 *
 * No database tables, queries, or authentication clients are initialized in Phase 1.
 * This module defines the expected environment variable contract for Phase 2+.
 */

export interface SupabaseEnvConfig {
  url: string | null;
  anonKey: string | null;
  isConfigured: boolean;
}

/**
 * Reads public Supabase environment variables without throwing during Phase 1.
 * Phase 2 will introduce strict server/browser Supabase clients using these values.
 */
export function getSupabaseEnv(): SupabaseEnvConfig {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? null;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? null;

  const isPlaceholder =
    !url ||
    !anonKey ||
    url.includes("your-supabase") ||
    anonKey.includes("your-supabase");

  return {
    url: isPlaceholder ? null : url,
    anonKey: isPlaceholder ? null : anonKey,
    isConfigured: !isPlaceholder,
  };
}
