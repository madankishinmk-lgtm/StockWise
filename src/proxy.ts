import type { NextRequest } from "next/server";
import { handleAuthProxy } from "@/lib/supabase/proxy";

/**
 * Next.js 16 Proxy entry point for Supabase SSR session cookie refresh
 * and route-boundary redirects.
 */
export async function proxy(request: NextRequest) {
  return handleAuthProxy(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, sitemap.xml, robots.txt (metadata files)
     * - static asset extensions
     */
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
