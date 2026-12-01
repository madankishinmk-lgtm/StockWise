import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

class RedirectSignal extends Error {
  readonly destination: string;
  constructor(destination: string) {
    super(`NEXT_REDIRECT:${destination}`);
    this.destination = destination;
  }
}

const redirectMock = vi.fn((destination: string) => {
  throw new RedirectSignal(destination);
});

const createSupabaseServerClientMock = vi.fn();
const createSsrServerClientMock = vi.fn();
const getSupabaseEnvMock = vi.fn();

vi.mock("react", () => ({
  cache: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
}));

vi.mock("next/navigation", () => ({
  redirect: (destination: string) => redirectMock(destination),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: () => createSupabaseServerClientMock(),
}));

vi.mock("@/lib/supabase/config", () => ({
  getSupabaseEnv: () => getSupabaseEnvMock(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: (...args: unknown[]) =>
    createSsrServerClientMock(...args),
}));

import { signInAction, signOutAction } from "@/app/actions/auth";
import {
  assertAllowedRoles,
  AuthorizationError,
  getAuthContext,
  requireActiveProfile,
  requireRouteAccess,
} from "@/lib/auth/server";
import { AUTH_NO_STORE_HEADERS, handleAuthProxy } from "@/lib/supabase/proxy";

function buildMockSupabase(options: {
  signInResult?: { data: { user: unknown }; error: unknown };
  signOutResult?: { error: unknown };
  getUserResult?: { data: { user: unknown }; error: unknown };
  profileResult?: { data: unknown; error: unknown };
}) {
  const signOut = vi.fn(
    async () => options.signOutResult ?? { error: null }
  );
  const signInWithPassword = vi.fn(
    async () =>
      options.signInResult ?? {
        data: { user: null },
        error: { message: "Invalid login credentials" },
      }
  );
  const getUser = vi.fn(
    async () =>
      options.getUserResult ?? {
        data: { user: null },
        error: null,
      }
  );
  const maybeSingle = vi.fn(
    async () => options.profileResult ?? { data: null, error: null }
  );
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));

  return {
    auth: {
      signInWithPassword,
      signOut,
      getUser,
    },
    from,
  };
}

function makeFormData(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) {
    fd.set(k, v);
  }
  return fd;
}

describe("Server Authentication & Authorization Boundaries (Mocked)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSupabaseEnvMock.mockReturnValue({
      url: "http://127.0.0.1:55321",
      anonKey: "local-test-anon-key",
      isConfigured: true,
    });
  });

  it("rejects invalid login credentials with generic error (no email enumeration)", async () => {
    const supabase = buildMockSupabase({
      signInResult: {
        data: { user: null },
        error: { message: "User not found" },
      },
    });
    createSupabaseServerClientMock.mockResolvedValue(supabase);

    const state = await signInAction(
      { error: null, fieldErrors: {} },
      makeFormData({
        email: "unknown@bakery.example",
        password: "wrong-password",
        next: "/dashboard",
      })
    );

    expect(state.error).toBe("Invalid email or password.");
    expect(state.fieldErrors).toEqual({});
  });

  it("validates login inputs on the server before calling Supabase", async () => {
    const supabase = buildMockSupabase({});
    createSupabaseServerClientMock.mockResolvedValue(supabase);

    const state = await signInAction(
      { error: null, fieldErrors: {} },
      makeFormData({ email: "bad-email", password: "" })
    );

    expect(state.fieldErrors.email).toBe("Enter a valid email address.");
    expect(state.fieldErrors.password).toBe("Password is required.");
    expect(supabase.auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("redirects valid active user on login and strips unsafe redirect URLs", async () => {
    const uid = "11111111-1111-4111-8111-111111111111";
    const supabase = buildMockSupabase({
      signInResult: {
        data: { user: { id: uid, email: "cashier@bakery.example" } },
        error: null,
      },
      profileResult: {
        data: {
          id: uid,
          full_name: "Sari Cashier",
          role: "cashier",
          status: "active",
        },
        error: null,
      },
    });
    createSupabaseServerClientMock.mockResolvedValue(supabase);

    await expect(
      signInAction(
        { error: null, fieldErrors: {} },
        makeFormData({
          email: "cashier@bakery.example",
          password: "valid-password",
          next: "https://evil.example/steal",
        })
      )
    ).rejects.toMatchObject({ destination: "/dashboard" });

    await expect(
      signInAction(
        { error: null, fieldErrors: {} },
        makeFormData({
          email: "cashier@bakery.example",
          password: "valid-password",
          next: "/sales",
        })
      )
    ).rejects.toMatchObject({ destination: "/sales" });
  });

  it("denies access on login when profile is missing or inactive", async () => {
    const uid = "22222222-2222-4222-8222-222222222222";
    const supabaseMissing = buildMockSupabase({
      signInResult: {
        data: { user: { id: uid, email: "noprofile@bakery.example" } },
        error: null,
      },
      profileResult: { data: null, error: null },
    });
    createSupabaseServerClientMock.mockResolvedValue(supabaseMissing);

    await expect(
      signInAction(
        { error: null, fieldErrors: {} },
        makeFormData({
          email: "noprofile@bakery.example",
          password: "valid-password",
        })
      )
    ).rejects.toMatchObject({ destination: "/access-unavailable" });
  });

  it("fails closed when Supabase environment configuration is missing", async () => {
    createSupabaseServerClientMock.mockResolvedValue(null);

    const loginState = await signInAction(
      { error: null, fieldErrors: {} },
      makeFormData({
        email: "owner@bakery.example",
        password: "valid-password",
      })
    );
    expect(loginState.error).toContain("Authentication service is currently unavailable");

    await expect(requireActiveProfile()).rejects.toMatchObject({
      destination: "/login",
    });

    await expect(assertAllowedRoles(["owner"])).rejects.toThrow(
      AuthorizationError
    );
  });

  it("signs out with local scope via Supabase Auth and redirects to /login on success", async () => {
    const supabase = buildMockSupabase({ signOutResult: { error: null } });
    createSupabaseServerClientMock.mockResolvedValue(supabase);

    await expect(signOutAction()).rejects.toMatchObject({
      destination: "/login",
    });
    expect(supabase.auth.signOut).toHaveBeenCalledTimes(1);
    expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("does not silently succeed or redirect when Supabase signOut returns an error", async () => {
    const supabase = buildMockSupabase({
      signOutResult: { error: { message: "Auth server unreachable" } },
    });
    createSupabaseServerClientMock.mockResolvedValue(supabase);

    const result = await signOutAction();
    expect(result.error).toBe(
      "Sign-out failed. Please retry to clear your session."
    );
    expect(redirectMock).not.toHaveBeenCalled();
    expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("returns safe sign-out error without redirecting when Supabase is unconfigured", async () => {
    createSupabaseServerClientMock.mockResolvedValue(null);

    const result = await signOutAction();
    expect(result.error).toContain("Unable to sign out");
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("redirects expired or invalid sessions away from protected routes", async () => {
    const supabase = buildMockSupabase({
      getUserResult: {
        data: { user: null },
        error: { message: "JWT expired" },
      },
    });
    createSupabaseServerClientMock.mockResolvedValue(supabase);

    expect(await getAuthContext()).toEqual({ status: "unauthenticated" });
    await expect(requireRouteAccess("/dashboard")).rejects.toMatchObject({
      destination: "/login",
    });
  });

  it("ignores client-editable user_metadata and enforces database profile role on direct route access", async () => {
    const uid = "33333333-3333-4333-8333-333333333333";
    // Simulate a cashier who tampered with client-editable user_metadata.role = "owner"
    const supabase = buildMockSupabase({
      getUserResult: {
        data: {
          user: {
            id: uid,
            email: "cashier@bakery.example",
            user_metadata: { role: "owner" },
          },
        },
        error: null,
      },
      profileResult: {
        data: {
          id: uid,
          full_name: "Cashier Staff",
          role: "cashier",
          status: "active",
        },
        error: null,
      },
    });
    createSupabaseServerClientMock.mockResolvedValue(supabase);

    const reportsAccess = await requireRouteAccess("/reports");
    expect(reportsAccess.authorized).toBe(false);
    expect(reportsAccess.user.role).toBe("cashier");

    const ingredientsAccess = await requireRouteAccess("/ingredients");
    expect(ingredientsAccess.authorized).toBe(false);

    const salesAccess = await requireRouteAccess("/sales");
    expect(salesAccess.authorized).toBe(true);

    await expect(assertAllowedRoles(["owner"])).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("blocks production_staff from sales, reports, and users on direct URL access", async () => {
    const uid = "44444444-4444-4444-8444-444444444444";
    const supabase = buildMockSupabase({
      getUserResult: {
        data: { user: { id: uid, email: "baker@bakery.example" } },
        error: null,
      },
      profileResult: {
        data: {
          id: uid,
          full_name: "Head Baker",
          role: "production_staff",
          status: "active",
        },
        error: null,
      },
    });
    createSupabaseServerClientMock.mockResolvedValue(supabase);

    expect((await requireRouteAccess("/production")).authorized).toBe(true);
    expect((await requireRouteAccess("/ingredients")).authorized).toBe(true);
    expect((await requireRouteAccess("/sales")).authorized).toBe(false);
    expect((await requireRouteAccess("/reports")).authorized).toBe(false);
    expect((await requireRouteAccess("/users")).authorized).toBe(false);
  });

  it("handles proxy redirects safely for unauthenticated, missing-env, and active sessions", async () => {
    // Missing env -> fail closed on protected route
    getSupabaseEnvMock.mockReturnValue({
      url: null,
      anonKey: null,
      isConfigured: false,
    });
    const unconfiguredRes = await handleAuthProxy(
      new NextRequest("http://localhost:3000/reports")
    );
    expect(unconfiguredRes.status).toBe(307);
    expect(unconfiguredRes.headers.get("location")).toBe(
      "http://localhost:3000/login"
    );

    // Configured env + unauthenticated user -> redirect with safe ?next=
    getSupabaseEnvMock.mockReturnValue({
      url: "http://127.0.0.1:55321",
      anonKey: "local-test-anon-key",
      isConfigured: true,
    });
    createSsrServerClientMock.mockReturnValue(
      buildMockSupabase({
        getUserResult: { data: { user: null }, error: null },
      })
    );
    const unauthRes = await handleAuthProxy(
      new NextRequest("http://localhost:3000/sales")
    );
    expect(unauthRes.status).toBe(307);
    expect(unauthRes.headers.get("location")).toBe(
      "http://localhost:3000/login?next=%2Fsales"
    );

    // Active verified user on /login with unsafe ?next -> redirects cleanly to /dashboard
    const uid = "55555555-5555-4555-8555-555555555555";
    createSsrServerClientMock.mockReturnValue(
      buildMockSupabase({
        getUserResult: {
          data: { user: { id: uid, email: "owner@bakery.example" } },
          error: null,
        },
        profileResult: {
          data: {
            id: uid,
            full_name: "Bakery Owner",
            role: "owner",
            status: "active",
          },
          error: null,
        },
      })
    );
    const activeLoginRes = await handleAuthProxy(
      new NextRequest("http://localhost:3000/login?next=https://evil.example")
    );
    expect(activeLoginRes.status).toBe(307);
    expect(activeLoginRes.headers.get("location")).toBe(
      "http://localhost:3000/dashboard"
    );

    // Verified auth user with missing/inactive profile on /login does NOT loop
    createSsrServerClientMock.mockReturnValue(
      buildMockSupabase({
        getUserResult: {
          data: { user: { id: uid, email: "inactive@bakery.example" } },
          error: null,
        },
        profileResult: { data: null, error: null },
      })
    );
    const inactiveLoginRes = await handleAuthProxy(
      new NextRequest("http://localhost:3000/login")
    );
    expect(inactiveLoginRes.status).toBe(200);
    expect(inactiveLoginRes.headers.get("cache-control")).toBe(
      AUTH_NO_STORE_HEADERS["Cache-Control"]
    );
  });

  it("preserves refreshed cookies and @supabase/ssr anti-caching headers on both normal and redirect responses", async () => {
    const uid = "66666666-6666-4666-8666-666666666666";

    // Simulate @supabase/ssr@0.12+ calling setAll twice: first with cache headers,
    // second with empty headers `{}` (as documented in @supabase/ssr types.d.ts).
    createSsrServerClientMock.mockImplementation(
      (
        _url: string,
        _key: string,
        options: {
          cookies: {
            setAll: (
              cookies: Array<{
                name: string;
                value: string;
                options?: Record<string, unknown>;
              }>,
              headers?: Record<string, string>
            ) => void;
          };
        }
      ) => ({
        auth: {
          getUser: vi.fn(async () => {
            options.cookies.setAll(
              [{ name: "sb-access-token", value: "refreshed-jwt-1", options: { path: "/" } }],
              {
                "Cache-Control":
                  "private, no-cache, no-store, must-revalidate, max-age=0",
                Expires: "0",
                Pragma: "no-cache",
              }
            );
            options.cookies.setAll(
              [{ name: "sb-refresh-token", value: "refreshed-tok-2", options: { path: "/" } }],
              {}
            );
            return {
              data: { user: { id: uid, email: "owner@bakery.example" } },
              error: null,
            };
          }),
        },
        from: vi.fn(() => ({
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({
                data: {
                  id: uid,
                  full_name: "Bakery Owner",
                  role: "owner",
                  status: "active",
                },
                error: null,
              })),
            })),
          })),
        })),
      })
    );

    // 1. Normal response on protected route preserves cookies AND anti-caching headers
    const normalRes = await handleAuthProxy(
      new NextRequest("http://localhost:3000/dashboard")
    );
    expect(normalRes.status).toBe(200);
    expect(normalRes.cookies.get("sb-refresh-token")?.value).toBe(
      "refreshed-tok-2"
    );
    expect(normalRes.headers.get("cache-control")).toBe(
      "private, no-cache, no-store, must-revalidate, max-age=0"
    );
    expect(normalRes.headers.get("pragma")).toBe("no-cache");
    expect(normalRes.headers.get("expires")).toBe("0");

    // 2. Redirect response (/login -> /dashboard) ALSO preserves cookies AND anti-caching headers
    const redirectRes = await handleAuthProxy(
      new NextRequest("http://localhost:3000/login")
    );
    expect(redirectRes.status).toBe(307);
    expect(redirectRes.headers.get("location")).toBe(
      "http://localhost:3000/dashboard"
    );
    expect(redirectRes.cookies.get("sb-refresh-token")?.value).toBe(
      "refreshed-tok-2"
    );
    expect(redirectRes.headers.get("cache-control")).toBe(
      "private, no-cache, no-store, must-revalidate, max-age=0"
    );
    expect(redirectRes.headers.get("pragma")).toBe("no-cache");
    expect(redirectRes.headers.get("expires")).toBe("0");
  });
});
