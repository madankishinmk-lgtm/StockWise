/**
 * StockWise — Local Supabase Authentication & RBAC Integration Tests (Hardened)
 *
 * Executed manually via: npm run test:integration
 * - FAIL-CLOSED: Never silently skips when local Supabase is stopped or
 *   misconfigured; fails with an actionable error message instead.
 * - LOCAL-ONLY: Explicitly rejects any non-loopback endpoint URL before setup,
 *   execution, and cleanup so hosted Supabase can NEVER be touched.
 * - VERIFIED CLEANUP: Tracks every created user ID immediately (surviving
 *   partial setup failures), deletes only tracked rows/accounts, checks all
 *   errors, and asserts post-cleanup that zero test profiles or auth users
 *   remain.
 * - Never prints credentials or keys.
 */

import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { validateProfileRecord } from "@/lib/auth/roles";
import {
  assertLocalSupabaseUrl,
  loadLocalSupabaseConfig,
  type LocalSupabaseConfig,
} from "../setup/local-supabase-config";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LOCAL_DB_CONTAINER = "supabase_db_StockWise";

function deleteTrackedLocalProfiles(userIds: readonly string[]): void {
  if (userIds.length === 0) return;

  for (const id of userIds) {
    if (!UUID_REGEX.test(id)) {
      throw new Error(`Refusing profile cleanup for invalid UUID format: ${id}`);
    }
  }

  const quotedIds = userIds.map((id) => `'${id}'`).join(", ");
  const sql = `DELETE FROM public.profiles WHERE id IN (${quotedIds});`;

  // Uses the local Docker postgres superuser role strictly for deleting the
  // exact tracked integration-test profiles without weakening service_role
  // grants or RLS policies.
  execFileSync(
    "docker",
    [
      "exec",
      LOCAL_DB_CONTAINER,
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      sql,
    ],
    {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
}

describe("Local Supabase Auth + Profile + RLS Integration", () => {
  let localConfig: LocalSupabaseConfig;
  let adminClient: SupabaseClient<Database>;
  const createdUserIds: string[] = [];

  const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const testPassword = `LocalOnly!${runId}99`;

  const users = {
    owner: {
      email: `int-owner-${runId}@stockwise.local.test`,
      id: "",
    },
    production: {
      email: `int-prod-${runId}@stockwise.local.test`,
      id: "",
    },
    cashier: {
      email: `int-cashier-${runId}@stockwise.local.test`,
      id: "",
    },
    inactiveOwner: {
      email: `int-inactive-${runId}@stockwise.local.test`,
      id: "",
    },
    missingProfile: {
      email: `int-noprofile-${runId}@stockwise.local.test`,
      id: "",
    },
  };

  function createFreshAnonClient(): SupabaseClient<Database> {
    assertLocalSupabaseUrl(localConfig.apiUrl);
    return createClient<Database>(localConfig.apiUrl, localConfig.anonKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  beforeAll(async () => {
    // Fail-closed: throws immediately if local Supabase is stopped, invalid, or non-local
    localConfig = loadLocalSupabaseConfig();
    assertLocalSupabaseUrl(localConfig.apiUrl);

    adminClient = createClient<Database>(
      localConfig.apiUrl,
      localConfig.serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    const specs: Array<{
      key: keyof typeof users;
      fullName?: string;
      role?: "owner" | "production_staff" | "cashier";
      status?: "active" | "inactive";
      metadataRole?: string;
    }> = [
      {
        key: "owner",
        fullName: "Local Test Owner",
        role: "owner",
        status: "active",
      },
      {
        key: "production",
        fullName: "Local Test Baker",
        role: "production_staff",
        status: "active",
      },
      {
        key: "cashier",
        fullName: "Local Test Cashier",
        role: "cashier",
        status: "active",
        // Deliberately inject client-editable metadata claiming owner
        metadataRole: "owner",
      },
      {
        key: "inactiveOwner",
        fullName: "Local Inactive Owner",
        role: "owner",
        status: "inactive",
      },
      {
        key: "missingProfile",
      },
    ];

    for (const spec of specs) {
      const { data, error } = await adminClient.auth.admin.createUser({
        email: users[spec.key].email,
        password: testPassword,
        email_confirm: true,
        user_metadata: spec.metadataRole ? { role: spec.metadataRole } : {},
      });

      if (error || !data.user) {
        throw new Error(
          `Failed to create local integration test auth user (${spec.key}): ${error?.message ?? "unknown error"}`
        );
      }

      // Track immediately BEFORE profile insert so partial setup failures
      // still trigger full cleanup in afterAll.
      users[spec.key].id = data.user.id;
      createdUserIds.push(data.user.id);

      if (spec.role && spec.status && spec.fullName) {
        const { error: profileError } = await adminClient
          .from("profiles")
          .insert({
            id: data.user.id,
            full_name: spec.fullName,
            role: spec.role,
            status: spec.status,
          });
        if (profileError) {
          throw new Error(
            `Failed to create local integration test profile (${spec.key}): ${profileError.message}`
          );
        }
      }
    }
  }, 30000);

  afterAll(async () => {
    if (!localConfig || !adminClient || createdUserIds.length === 0) {
      return;
    }

    // Re-verify local-only safety gate before performing any deletion
    assertLocalSupabaseUrl(localConfig.apiUrl);

    const cleanupErrors: string[] = [];

    // 1. Delete only tracked test profile rows via local Docker postgres
    try {
      deleteTrackedLocalProfiles(createdUserIds);
    } catch (err) {
      cleanupErrors.push(
        `Failed to delete tracked local profiles: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    // 2. Delete every tracked auth user and inspect every returned error
    for (const userId of createdUserIds) {
      const { error } = await adminClient.auth.admin.deleteUser(userId);
      if (error) {
        cleanupErrors.push(
          `Failed to delete auth user ${userId}: ${error.message}`
        );
      }
    }

    // 3. Post-cleanup verification: confirm zero tracked profiles remain
    const { data: remainingProfiles, error: profileVerifyError } =
      await adminClient
        .from("profiles")
        .select("id")
        .in("id", createdUserIds);

    if (profileVerifyError) {
      cleanupErrors.push(
        `Post-cleanup profile verification query failed: ${profileVerifyError.message}`
      );
    } else if (remainingProfiles && remainingProfiles.length > 0) {
      cleanupErrors.push(
        `Post-cleanup verification failed: ${remainingProfiles.length} test profile(s) still exist (${remainingProfiles.map((p) => p.id).join(", ")}).`
      );
    }

    // 4. Post-cleanup verification: confirm zero tracked auth users remain
    for (const userId of createdUserIds) {
      const { data: userLookup } =
        await adminClient.auth.admin.getUserById(userId);
      if (userLookup?.user) {
        cleanupErrors.push(
          `Post-cleanup verification failed: auth user ${userId} still exists.`
        );
      }
    }

    if (cleanupErrors.length > 0) {
      throw new Error(
        `Integration test cleanup verification failed:\n- ${cleanupErrors.join("\n- ")}`
      );
    }
  }, 30000);

  it("authenticates active owner, verifies session via getUser(), reads financial RPC, and signs out with local scope", async () => {
    const client = createFreshAnonClient();
    const { data: signInData, error: signInError } =
      await client.auth.signInWithPassword({
        email: users.owner.email,
        password: testPassword,
      });

    expect(signInError).toBeNull();
    expect(signInData.user?.id).toBe(users.owner.id);

    // Verify persisted session token via server-verified getUser()
    const { data: verified, error: verifyError } = await client.auth.getUser(
      signInData.session!.access_token
    );
    expect(verifyError).toBeNull();
    expect(verified.user?.id).toBe(users.owner.id);

    const { data: profile, error: profileError } = await client
      .from("profiles")
      .select("id, full_name, role, status")
      .eq("id", users.owner.id)
      .maybeSingle();

    expect(profileError).toBeNull();
    const checked = validateProfileRecord(
      users.owner.id,
      users.owner.email,
      profile
    );
    expect(checked.ok).toBe(true);
    if (checked.ok) {
      expect(checked.user.role).toBe("owner");
    }

    const { error: finError } = await client.rpc("get_owner_sales");
    expect(finError).toBeNull();

    // Sign out with explicit local scope and confirm client session is cleared
    const { error: signOutError } = await client.auth.signOut({
      scope: "local",
    });
    expect(signOutError).toBeNull();

    const { data: afterSignOut } = await client.auth.getUser();
    expect(afterSignOut.user).toBeNull();
  });

  it("rejects invalid password on real Supabase Auth", async () => {
    const client = createFreshAnonClient();
    const { data, error } = await client.auth.signInWithPassword({
      email: users.owner.email,
      password: "WrongPassword!999",
    });
    expect(error).not.toBeNull();
    expect(data.user).toBeNull();
  });

  it("enforces database profile role for cashier even when user_metadata claims owner", async () => {
    const client = createFreshAnonClient();
    const { data: signInData, error } = await client.auth.signInWithPassword({
      email: users.cashier.email,
      password: testPassword,
    });
    expect(error).toBeNull();
    expect(signInData.user?.user_metadata?.role).toBe("owner");

    const { data: profile } = await client
      .from("profiles")
      .select("id, full_name, role, status")
      .eq("id", users.cashier.id)
      .maybeSingle();

    const checked = validateProfileRecord(
      users.cashier.id,
      users.cashier.email,
      profile
    );
    expect(checked.ok).toBe(true);
    if (checked.ok) {
      expect(checked.user.role).toBe("cashier");
    }

    // Financial RPC and raw ingredients must still be denied by PostgreSQL
    const { error: finError } = await client.rpc("get_owner_sales");
    expect(finError).not.toBeNull();

    const { data: ingredients } = await client
      .from("ingredients")
      .select("id");
    expect(ingredients).toEqual([]);
  });

  it("blocks production_staff from owner financial RPCs while allowing ingredients", async () => {
    const client = createFreshAnonClient();
    const { error } = await client.auth.signInWithPassword({
      email: users.production.email,
      password: testPassword,
    });
    expect(error).toBeNull();

    const { error: finError } = await client.rpc("get_owner_sales");
    expect(finError).not.toBeNull();

    const { data: ingredients, error: ingError } = await client
      .from("ingredients")
      .select("id, code");
    expect(ingError).toBeNull();
    expect(Array.isArray(ingredients)).toBe(true);
  });

  it("denies inactive owner and missing-profile users at both RLS and profile validation layers", async () => {
    for (const key of ["inactiveOwner", "missingProfile"] as const) {
      const client = createFreshAnonClient();
      const { error: signInError } = await client.auth.signInWithPassword({
        email: users[key].email,
        password: testPassword,
      });
      expect(signInError).toBeNull();

      const { data: profile } = await client
        .from("profiles")
        .select("id, full_name, role, status")
        .eq("id", users[key].id)
        .maybeSingle();

      // RLS hides inactive profiles just like missing profiles -> fail closed
      expect(profile).toBeNull();
      expect(
        validateProfileRecord(users[key].id, users[key].email, profile).ok
      ).toBe(false);

      const { error: finError } = await client.rpc("get_owner_sales");
      expect(finError).not.toBeNull();
    }
  });
});
