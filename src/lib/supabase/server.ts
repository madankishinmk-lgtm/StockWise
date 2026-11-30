import "server-only";

import { cookies } from "next/headers";
import { connection } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getSupabaseEnv } from "./config";

/**
 * Creates a request-scoped Supabase SSR client for Server Components,
 * Server Actions, and Route Handlers using ONLY validated public anon or
 * publishable credentials and request cookies (never the service-role key).
 *
 * Returns null if Supabase public environment variables are missing, invalid,
 * or rejected, so server callers fail closed without breaking static builds
 * or CI.
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient<Database> | null> {
  const { url, anonKey, isConfigured } = getSupabaseEnv();

  if (!isConfigured || !url || !anonKey) {
    return null;
  }

  const cookieStore = await cookies();

  // Cache Components: Supabase Auth (`auth.getUser()` / session expiry checks in
  // GoTrueClient) reads `Date.now()`. Next.js treats that as an unstable value if
  // it runs during prerender / validation renders, where `cookies()` can resolve
  // with sample data. `connection()` stops prerendering here so everything after
  // it (client creation and every auth call) only runs for a real user request.
  // Callers already sit inside <Suspense>, so the static shell is unchanged.
  await connection();

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet, _headers) {
        // Next.js Server Actions and dynamic Route Handlers already execute
        // uncached per request, and navigation-level cache-control headers are
        // enforced in `src/lib/supabase/proxy.ts`.
        void _headers;
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot mutate response cookies directly.
          // Session cookie refresh is persisted by `src/proxy.ts` and Server Actions.
        }
      },
    },
  });
}
