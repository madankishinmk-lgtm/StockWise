import "server-only";

import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/types/database";
import { getSupabaseEnv } from "./config";
import {
  isProtectedPath,
  sanitizeRedirectPath,
  validateProfileRecord,
} from "@/lib/auth/roles";

export const AUTH_NO_STORE_HEADERS: Readonly<Record<string, string>> = {
  "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
};

function applyHeaders(
  target: NextResponse,
  headers: Iterable<[string, string]>
): void {
  for (const [key, value] of headers) {
    target.headers.set(key, value);
  }
}

function applyAuthResponseState(
  source: NextResponse,
  target: NextResponse,
  capturedHeaders: Map<string, string>,
  enforceNoStore: boolean
): NextResponse {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });

  applyHeaders(target, capturedHeaders.entries());

  if (enforceNoStore) {
    applyHeaders(target, Object.entries(AUTH_NO_STORE_HEADERS));
  }

  return target;
}

/**
 * Refreshes Supabase Auth session cookies on incoming requests, preserves
 * `@supabase/ssr` anti-caching headers on both normal and redirect responses,
 * and enforces route-level redirect hygiene.
 *
 * Proxy is NOT the sole authorization mechanism: protected layouts, pages,
 * Server Actions, and PostgreSQL RLS independently enforce active profile
 * and role-based authorization on every request.
 */
export async function handleAuthProxy(
  request: NextRequest
): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  const { url, anonKey, isConfigured } = getSupabaseEnv();

  const isAuthSensitiveRoute =
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/access-unavailable" ||
    isProtectedPath(pathname);

  // Fail closed when Supabase env vars are missing/placeholder/invalid:
  // never allow unauthenticated access to protected routes.
  if (!isConfigured || !url || !anonKey) {
    if (pathname === "/" || isProtectedPath(pathname)) {
      const redirectResponse = NextResponse.redirect(
        new URL("/login", request.url)
      );
      applyHeaders(redirectResponse, Object.entries(AUTH_NO_STORE_HEADERS));
      return redirectResponse;
    }

    const nextResponse = NextResponse.next({ request });
    if (isAuthSensitiveRoute) {
      applyHeaders(nextResponse, Object.entries(AUTH_NO_STORE_HEADERS));
    }
    return nextResponse;
  }

  let supabaseResponse = NextResponse.next({ request });
  const capturedAuthHeaders = new Map<string, string>();
  let wroteAuthCookies = false;

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        if (cookiesToSet.length > 0) {
          wroteAuthCookies = true;
        }

        // @supabase/ssr@0.12+ delivers anti-caching headers only on the first
        // cookie write for a client. Persist them in `capturedAuthHeaders` so
        // recreating `supabaseResponse` never drops them.
        if (headers) {
          for (const [key, value] of Object.entries(headers)) {
            capturedAuthHeaders.set(key, value);
          }
        }

        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        supabaseResponse = NextResponse.next({ request });

        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });

        applyHeaders(supabaseResponse, capturedAuthHeaders.entries());
      },
    },
  });

  // Always verify user authenticity with Supabase Auth (never trust getSession())
  const {
    data: { user: authUser },
    error: authError,
  } = await supabase.auth.getUser();

  const isVerifiedUser = !authError && Boolean(authUser);
  const mustPreventSharedCaching =
    isAuthSensitiveRoute || isVerifiedUser || wroteAuthCookies;

  // Root path: redirect cleanly based on verified auth state
  if (pathname === "/") {
    const targetPath = isVerifiedUser ? "/dashboard" : "/login";
    return applyAuthResponseState(
      supabaseResponse,
      NextResponse.redirect(new URL(targetPath, request.url)),
      capturedAuthHeaders,
      true
    );
  }

  // Protected application routes: redirect unauthenticated visitors to /login
  if (isProtectedPath(pathname) && !isVerifiedUser) {
    const loginUrl = new URL("/login", request.url);
    const safeNext = sanitizeRedirectPath(`${pathname}${search}`, "/dashboard");
    if (safeNext !== "/dashboard") {
      loginUrl.searchParams.set("next", safeNext);
    }
    return applyAuthResponseState(
      supabaseResponse,
      NextResponse.redirect(loginUrl),
      capturedAuthHeaders,
      true
    );
  }

  // Login route: redirect ONLY if user has a verified session AND active profile
  // (avoids redirect loops for missing/inactive profiles)
  if (pathname === "/login" && isVerifiedUser && authUser) {
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id, full_name, role, status")
      .eq("id", authUser.id)
      .maybeSingle();

    if (!profileError) {
      const validation = validateProfileRecord(
        authUser.id,
        authUser.email,
        profile
      );
      if (validation.ok) {
        const nextParam = request.nextUrl.searchParams.get("next");
        const safeNext = sanitizeRedirectPath(nextParam, "/dashboard");
        return applyAuthResponseState(
          supabaseResponse,
          NextResponse.redirect(new URL(safeNext, request.url)),
          capturedAuthHeaders,
          true
        );
      }
    }
  }

  applyHeaders(supabaseResponse, capturedAuthHeaders.entries());
  if (mustPreventSharedCaching) {
    applyHeaders(supabaseResponse, Object.entries(AUTH_NO_STORE_HEADERS));
  }

  return supabaseResponse;
}
