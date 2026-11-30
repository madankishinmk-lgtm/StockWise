"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getSupabaseEnv } from "./config";

let browserClient: SupabaseClient<Database> | null = null;
let cachedSignature: string | null = null;

/**
 * Returns a browser-side Supabase client using ONLY validated public anon or
 * publishable credentials accessed via Next.js-inlined `NEXT_PUBLIC_*` vars.
 *
 * Returns null if public Supabase configuration is missing, malformed, or
 * rejected for containing a secret/service-role key, ensuring fail-closed
 * behavior rather than fabricating a session.
 */
export function createSupabaseBrowserClient(): SupabaseClient<Database> | null {
  const { url, anonKey, isConfigured } = getSupabaseEnv();

  if (!isConfigured || !url || !anonKey) {
    browserClient = null;
    cachedSignature = null;
    return null;
  }

  const signature = `${url}|${anonKey}`;
  if (!browserClient || cachedSignature !== signature) {
    browserClient = createBrowserClient<Database>(url, anonKey);
    cachedSignature = signature;
  }

  return browserClient;
}
