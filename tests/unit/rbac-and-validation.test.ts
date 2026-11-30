import { describe, expect, it } from "vitest";
import {
  canAccessRoute,
  canViewFinancialData,
  filterNavigationForRole,
  getInitials,
  getRoleLabel,
  isProtectedPath,
  isValidUserRole,
  sanitizeRedirectPath,
  validateLoginInput,
  validateProfileRecord,
} from "@/lib/auth/roles";
import { navigationGroups } from "@/lib/navigation";
import {
  getSupabaseEnv,
  isPrivilegedOrSecretSupabaseKey,
} from "@/lib/supabase/config";
import {
  assertLocalSupabaseUrl,
  parseLocalSupabaseStatusOutput,
} from "../setup/local-supabase-config";

describe("Login Input Validation (Unit)", () => {
  it("accepts valid email and password and normalizes email case/whitespace", () => {
    const result = validateLoginInput("  Owner@Bakery.Example  ", "secret123");
    expect(result.valid).toBe(true);
    expect(result.email).toBe("owner@bakery.example");
    expect(result.password).toBe("secret123");
    expect(result.fieldErrors).toEqual({});
  });

  it("rejects missing email and missing password", () => {
    const result = validateLoginInput("", "");
    expect(result.valid).toBe(false);
    expect(result.fieldErrors.email).toBe("Email address is required.");
    expect(result.fieldErrors.password).toBe("Password is required.");
  });

  it("rejects whitespace-only password", () => {
    const result = validateLoginInput("cashier@bakery.example", "   ");
    expect(result.valid).toBe(false);
    expect(result.fieldErrors.password).toBe("Password is required.");
  });

  it("rejects invalid email formats", () => {
    for (const badEmail of [
      "not-an-email",
      "missing@domain",
      "@bakery.example",
      "two words@bakery.example",
    ]) {
      const result = validateLoginInput(badEmail, "validPass1");
      expect(result.valid).toBe(false);
      expect(result.fieldErrors.email).toBe("Enter a valid email address.");
    }
  });
});

describe("Open-Redirect Protection (Unit)", () => {
  it("preserves safe internal protected routes and query strings", () => {
    expect(sanitizeRedirectPath("/dashboard")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/sales")).toBe("/sales");
    expect(sanitizeRedirectPath("/reports?period=month")).toBe(
      "/reports?period=month"
    );
  });

  it("rejects external, protocol-relative, backslash, control-char, and loop URLs", () => {
    const unsafeTargets = [
      "https://evil.example/phish",
      "http://evil.example",
      "//evil.example/dashboard",
      "/\\evil.example",
      "javascript:alert(1)",
      "/dashboard\r\nSet-Cookie: a=b",
      "/login",
      "/login?next=/dashboard",
      "/access-unavailable",
      "/unknown-public-path",
      "",
      null,
      undefined,
    ];

    for (const target of unsafeTargets) {
      expect(sanitizeRedirectPath(target)).toBe("/dashboard");
    }
  });
});

describe("Profile Validation (Unit)", () => {
  const uid = "11111111-1111-4111-8111-111111111111";

  it("accepts active owner, production_staff, and cashier profiles", () => {
    for (const role of ["owner", "production_staff", "cashier"] as const) {
      const res = validateProfileRecord(uid, `${role}@bakery.example`, {
        id: uid,
        full_name: `Active ${role}`,
        role,
        status: "active",
      });
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.user.role).toBe(role);
        expect(res.user.status).toBe("active");
        expect(res.user.id).toBe(uid);
      }
    }
  });

  it("rejects missing profile without assigning any default role", () => {
    const res = validateProfileRecord(uid, "user@bakery.example", null);
    expect(res).toEqual({ ok: false, reason: "missing_profile" });
  });

  it("rejects inactive account even for owner role", () => {
    const res = validateProfileRecord(uid, "owner@bakery.example", {
      id: uid,
      full_name: "Former Owner",
      role: "owner",
      status: "inactive",
    });
    expect(res).toEqual({ ok: false, reason: "inactive_account" });
  });

  it("rejects unknown or tampered role values", () => {
    for (const badRole of ["superadmin", "admin", "", null, 123]) {
      const res = validateProfileRecord(uid, "user@bakery.example", {
        id: uid,
        full_name: "Tampered Role",
        role: badRole,
        status: "active",
      });
      expect(res).toEqual({ ok: false, reason: "invalid_role" });
    }
  });

  it("rejects mismatched profile ID and invalid status", () => {
    expect(
      validateProfileRecord(uid, "user@bakery.example", {
        id: "22222222-2222-4222-8222-222222222222",
        full_name: "Other User",
        role: "owner",
        status: "active",
      })
    ).toEqual({ ok: false, reason: "id_mismatch" });

    expect(
      validateProfileRecord(uid, "user@bakery.example", {
        id: uid,
        full_name: "Bad Status",
        role: "owner",
        status: "suspended",
      })
    ).toEqual({ ok: false, reason: "invalid_status" });
  });
});

describe("Role-Based Access Matrix (Unit)", () => {
  const allRoutes = [
    "/dashboard",
    "/ingredients",
    "/products",
    "/recipes",
    "/production",
    "/sales",
    "/reports",
    "/users",
  ] as const;

  it("authorizes owner for all 8 routes and financial data", () => {
    for (const route of allRoutes) {
      expect(canAccessRoute("owner", route)).toBe(true);
    }
    expect(canViewFinancialData("owner")).toBe(true);
  });

  it("restricts production_staff from sales, reports, users, and financial data", () => {
    expect(canAccessRoute("production_staff", "/dashboard")).toBe(true);
    expect(canAccessRoute("production_staff", "/ingredients")).toBe(true);
    expect(canAccessRoute("production_staff", "/products")).toBe(true);
    expect(canAccessRoute("production_staff", "/recipes")).toBe(true);
    expect(canAccessRoute("production_staff", "/production")).toBe(true);

    expect(canAccessRoute("production_staff", "/sales")).toBe(false);
    expect(canAccessRoute("production_staff", "/reports")).toBe(false);
    expect(canAccessRoute("production_staff", "/users")).toBe(false);
    expect(canViewFinancialData("production_staff")).toBe(false);
  });

  it("restricts cashier from ingredients, recipes, production, reports, users, and financial data", () => {
    expect(canAccessRoute("cashier", "/dashboard")).toBe(true);
    expect(canAccessRoute("cashier", "/products")).toBe(true);
    expect(canAccessRoute("cashier", "/sales")).toBe(true);

    expect(canAccessRoute("cashier", "/ingredients")).toBe(false);
    expect(canAccessRoute("cashier", "/recipes")).toBe(false);
    expect(canAccessRoute("cashier", "/production")).toBe(false);
    expect(canAccessRoute("cashier", "/reports")).toBe(false);
    expect(canAccessRoute("cashier", "/users")).toBe(false);
    expect(canViewFinancialData("cashier")).toBe(false);
  });

  it("fails closed for unknown roles and unmapped paths", () => {
    expect(isValidUserRole("superadmin")).toBe(false);
    expect(canAccessRoute("superadmin", "/dashboard")).toBe(false);
    expect(canAccessRoute(null, "/dashboard")).toBe(false);
    expect(canAccessRoute("owner", "/nonexistent")).toBe(false);
    expect(canViewFinancialData("superadmin")).toBe(false);
    expect(isProtectedPath("/login")).toBe(false);
    expect(isProtectedPath("/dashboard")).toBe(true);
  });

  it("filters sidebar navigation strictly by role and omits empty groups", () => {
    const ownerHrefs = filterNavigationForRole(navigationGroups, "owner").flatMap(
      (g) => g.items.map((i) => i.href)
    );
    expect(ownerHrefs).toEqual([
      "/dashboard",
      "/ingredients",
      "/products",
      "/recipes",
      "/production",
      "/sales",
      "/reports",
      "/users",
    ]);

    const prodGroups = filterNavigationForRole(
      navigationGroups,
      "production_staff"
    );
    expect(prodGroups.map((g) => g.label)).not.toContain("Management");
    expect(prodGroups.flatMap((g) => g.items.map((i) => i.href))).toEqual([
      "/dashboard",
      "/ingredients",
      "/products",
      "/recipes",
      "/production",
    ]);

    const cashierGroups = filterNavigationForRole(navigationGroups, "cashier");
    expect(cashierGroups.map((g) => g.label)).not.toContain("Management");
    expect(cashierGroups.flatMap((g) => g.items.map((i) => i.href))).toEqual([
      "/dashboard",
      "/products",
      "/sales",
    ]);

    expect(filterNavigationForRole(navigationGroups, "invalid")).toEqual([]);
  });

  it("computes initials and role labels cleanly", () => {
    expect(getInitials("Budi Santoso")).toBe("BS");
    expect(getInitials("Sari")).toBe("SA");
    expect(getInitials("   ")).toBe("SW");
    expect(getRoleLabel("owner")).toBe("Owner / Administrator");
    expect(getRoleLabel("production_staff")).toBe("Production Staff");
    expect(getRoleLabel("cashier")).toBe("Cashier");
  });
});

describe("Supabase Public Env Fail-Closed & Privileged Key Guard (Unit)", () => {
  function makeSyntheticJwt(payload: Record<string, unknown>): string {
    const encode = (obj: Record<string, unknown>) =>
      Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
    return `${encode({ alg: "HS256", typ: "JWT" })}.${encode(payload)}.synthetic-signature`;
  }

  it("marks missing, placeholder, or malformed URL env vars as unconfigured", () => {
    expect(getSupabaseEnv({})).toMatchObject({
      isConfigured: false,
      rejectionReason: "missing",
    });
    expect(
      getSupabaseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "your-supabase-project-url",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "your-supabase-anon-key",
      })
    ).toMatchObject({
      isConfigured: false,
      rejectionReason: "missing",
    });
    expect(
      getSupabaseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "not-a-url",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_valid_example_key",
      })
    ).toMatchObject({
      isConfigured: false,
      rejectionReason: "invalid_url",
    });
  });

  it("accepts modern publishable keys and legacy anon JWT keys", () => {
    const publishable = getSupabaseEnv({
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_local_example_key",
    });
    expect(publishable).toEqual({
      url: "http://127.0.0.1:55321",
      anonKey: "sb_publishable_local_example_key",
      isConfigured: true,
      rejectionReason: null,
    });

    const anonJwt = makeSyntheticJwt({ iss: "supabase", role: "anon" });
    const legacyAnon = getSupabaseEnv({
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: anonJwt,
    });
    expect(legacyAnon.isConfigured).toBe(true);
    expect(legacyAnon.rejectionReason).toBeNull();
  });

  it("rejects modern sb_secret_, CLI sbp_, and legacy service_role / privileged JWT keys in public env", () => {
    const serviceRoleJwt = makeSyntheticJwt({
      iss: "supabase",
      role: "service_role",
    });
    const adminJwt = makeSyntheticJwt({
      iss: "supabase",
      role: "supabase_admin",
    });

    for (const secretKey of [
      "sb_secret_synthetic_do_not_use_in_public",
      "sbp_synthetic_personal_access_token",
      "service_role_synthetic_key",
      serviceRoleJwt,
      adminJwt,
    ]) {
      expect(isPrivilegedOrSecretSupabaseKey(secretKey)).toBe(true);

      const env = getSupabaseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: secretKey,
      });
      expect(env).toEqual({
        url: null,
        anonKey: null,
        isConfigured: false,
        rejectionReason: "privileged_key",
      });
    }
  });
});

describe("Local Integration Config Fail-Closed Parser (Unit)", () => {
  it("fails clearly on empty or malformed CLI output", () => {
    expect(() => parseLocalSupabaseStatusOutput("")).toThrow(
      /did not return valid JSON/
    );
    expect(() => parseLocalSupabaseStatusOutput("{not-json}")).toThrow(
      /unable to parse JSON/
    );
  });

  it("fails clearly when required fields are missing without echoing secrets", () => {
    expect(() =>
      parseLocalSupabaseStatusOutput(
        JSON.stringify({ API_URL: "http://127.0.0.1:55321" })
      )
    ).toThrow(/ANON_KEY, SERVICE_ROLE_KEY/);
  });

  it("rejects non-local endpoints and accepts loopback endpoints", () => {
    expect(() =>
      assertLocalSupabaseUrl("https://projectref.supabase.co")
    ).toThrow(/refusing non-local endpoint host/);

    expect(() =>
      parseLocalSupabaseStatusOutput(
        JSON.stringify({
          API_URL: "https://hosted-project.supabase.co",
          ANON_KEY: "sb_publishable_test",
          SERVICE_ROLE_KEY: "sb_secret_test",
        })
      )
    ).toThrow(/refusing non-local endpoint host/);

    const valid = parseLocalSupabaseStatusOutput(
      `Stopped services: []\n${JSON.stringify({
        API_URL: "http://127.0.0.1:55321",
        ANON_KEY: "sb_publishable_local_test",
        SERVICE_ROLE_KEY: "sb_secret_local_test",
      })}`
    );
    expect(valid.apiUrl).toBe("http://127.0.0.1:55321");
  });
});
