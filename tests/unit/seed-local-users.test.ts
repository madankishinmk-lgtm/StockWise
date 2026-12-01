import { describe, expect, it, vi } from "vitest";
import {
  assertBootstrapLocalUrl,
  bootstrapLocalUsers,
  loadLocalUserSpecsFromEnv,
  parseEnvFileContent,
  validateLocalSeedUserSpec,
  type ExistingAuthUser,
  type ExistingProfileRow,
  type LocalAuthBootstrapClient,
  type LocalSeedUserSpec,
} from "../../scripts/seed-local-users";

function makeValidEnv(): Record<string, string> {
  return {
    LOCAL_SEED_OWNER_EMAIL: "owner@stockwise.local",
    LOCAL_SEED_OWNER_PASSWORD: "LocalOwner#Test99",
    LOCAL_SEED_OWNER_NAME: "Local Bakery Owner",
    LOCAL_SEED_CASHIER_EMAIL: "cashier@stockwise.local",
    LOCAL_SEED_CASHIER_PASSWORD: "LocalCashier#Test99",
    LOCAL_SEED_CASHIER_NAME: "Local Bakery Cashier",
    LOCAL_SEED_PRODUCTION_EMAIL: "baker@stockwise.local",
    LOCAL_SEED_PRODUCTION_PASSWORD: "LocalBaker#Test99",
    LOCAL_SEED_PRODUCTION_NAME: "Local Bakery Baker",
  };
}

function createInMemoryBootstrapClient(initial?: {
  users?: ExistingAuthUser[];
  profiles?: ExistingProfileRow[];
}) {
  const authUsers = new Map<string, ExistingAuthUser>();
  const profiles = new Map<string, ExistingProfileRow>();

  for (const user of initial?.users ?? []) {
    authUsers.set(user.id, { ...user });
  }
  for (const profile of initial?.profiles ?? []) {
    profiles.set(profile.id, { ...profile });
  }

  let nextId = 1;

  const client: LocalAuthBootstrapClient = {
    listAuthUsers: vi.fn(async (page: number, perPage: number) => {
      const all = Array.from(authUsers.values());
      const start = (page - 1) * perPage;
      return {
        users: all.slice(start, start + perPage),
        error: null,
      };
    }),
    createAuthUser: vi.fn(async ({ email }) => {
      const id = `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`;
      authUsers.set(id, { id, email });
      return { userId: id, error: null };
    }),
    getProfileById: vi.fn(async (userId: string) => ({
      profile: profiles.get(userId) ?? null,
      error: null,
    })),
    insertProfile: vi.fn(async (input) => {
      profiles.set(input.id, { ...input });
      return { error: null };
    }),
    updateProfile: vi.fn(async (input) => {
      profiles.set(input.id, { ...input });
      return { error: null };
    }),
  };

  return { client, authUsers, profiles };
}

describe("Local-only Supabase auth bootstrap — URL safety guards", () => {
  it("refuses hosted Supabase and non-loopback URLs", () => {
    const forbiddenUrls = [
      "https://dhrfrwwuyaffosfuklho.supabase.co",
      "https://my-project.supabase.in",
      "https://api.stockwise.example.com",
      "http://192.168.1.50:55321",
      "ftp://127.0.0.1:55321",
      "not-a-valid-url",
      "",
    ];

    for (const url of forbiddenUrls) {
      expect(() => assertBootstrapLocalUrl(url)).toThrow(
        /Local auth bootstrap aborted/
      );
    }
  });

  it("allows strictly local loopback URLs", () => {
    expect(assertBootstrapLocalUrl("http://127.0.0.1:55321").hostname).toBe(
      "127.0.0.1"
    );
    expect(assertBootstrapLocalUrl("http://localhost:55321").hostname).toBe(
      "localhost"
    );
    expect(assertBootstrapLocalUrl("http://[::1]:55321").hostname).toBe("[::1]");
  });

  it("refuses bootstrap execution if either apiUrl or envSupabaseUrl is non-local", async () => {
    const specs = loadLocalUserSpecsFromEnv(makeValidEnv());
    const { client } = createInMemoryBootstrapClient();

    await expect(
      bootstrapLocalUsers({
        apiUrl: "https://dhrfrwwuyaffosfuklho.supabase.co",
        client,
        users: specs,
      })
    ).rejects.toThrow(/refusing non-local endpoint host/i);

    await expect(
      bootstrapLocalUsers({
        apiUrl: "http://127.0.0.1:55321",
        envSupabaseUrl: "https://dhrfrwwuyaffosfuklho.supabase.co",
        client,
        users: specs,
      })
    ).rejects.toThrow(/refusing non-local endpoint host/i);

    expect(client.listAuthUsers).not.toHaveBeenCalled();
    expect(client.createAuthUser).not.toHaveBeenCalled();
  });
});

describe("Local-only Supabase auth bootstrap — configuration & role validation", () => {
  it("fails closed when required local credential variables are missing", () => {
    expect(() => loadLocalUserSpecsFromEnv({})).toThrow(
      /missing required local user configuration/i
    );

    const partial = makeValidEnv();
    delete (partial as Record<string, string | undefined>).LOCAL_SEED_CASHIER_PASSWORD;
    expect(() => loadLocalUserSpecsFromEnv(partial)).toThrow(
      /LOCAL_SEED_CASHIER_PASSWORD/
    );
  });

  it("rejects placeholder passwords, short passwords, and duplicate emails without leaking secrets", () => {
    const withPlaceholder = makeValidEnv();
    withPlaceholder.LOCAL_SEED_OWNER_PASSWORD = "CHANGE_ME_LOCAL_OWNER_PASSWORD";
    expect(() => loadLocalUserSpecsFromEnv(withPlaceholder)).toThrow(
      /placeholder password detected/i
    );

    const withShortPassword = makeValidEnv();
    withShortPassword.LOCAL_SEED_OWNER_PASSWORD = "short";
    try {
      loadLocalUserSpecsFromEnv(withShortPassword);
      expect.unreachable("Expected short password to throw");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      expect(msg).toMatch(/at least 8 characters/i);
      expect(msg).not.toContain("short");
    }

    const withDuplicateEmail = makeValidEnv();
    withDuplicateEmail.LOCAL_SEED_CASHIER_EMAIL = "OWNER@stockwise.local";
    expect(() => loadLocalUserSpecsFromEnv(withDuplicateEmail)).toThrow(
      /duplicate email/i
    );
  });

  it("rejects invalid roles and non-active statuses", () => {
    expect(() =>
      validateLocalSeedUserSpec({
        key: "owner",
        email: "owner@stockwise.local",
        password: "LocalOwner#Test99",
        fullName: "Local Owner",
        role: "superadmin",
        status: "active",
      })
    ).toThrow(/invalid profile role/i);

    expect(() =>
      validateLocalSeedUserSpec({
        key: "owner",
        email: "owner@stockwise.local",
        password: "LocalOwner#Test99",
        fullName: "Local Owner",
        role: "owner",
        status: "inactive",
      })
    ).toThrow(/must have status "active"/i);
  });

  it("parses .env.local.users content ignoring comments and stripping quotes", () => {
    const parsed = parseEnvFileContent(`
      # Comment line
      LOCAL_SEED_OWNER_EMAIL="owner@stockwise.local"
      LOCAL_SEED_OWNER_NAME='Local Bakery Owner'
      LOCAL_SEED_OWNER_PASSWORD=LocalOwner#Test99
    `);

    expect(parsed).toEqual({
      LOCAL_SEED_OWNER_EMAIL: "owner@stockwise.local",
      LOCAL_SEED_OWNER_NAME: "Local Bakery Owner",
      LOCAL_SEED_OWNER_PASSWORD: "LocalOwner#Test99",
    });
  });
});

describe("Local-only Supabase auth bootstrap — idempotency, existing users & fail-safe behavior", () => {
  it("is idempotent across repeated runs and never creates duplicate users", async () => {
    const specs = loadLocalUserSpecsFromEnv(makeValidEnv());
    const { client, authUsers, profiles } = createInMemoryBootstrapClient();

    const first = await bootstrapLocalUsers({
      apiUrl: "http://127.0.0.1:55321",
      client,
      users: specs,
    });

    expect(first.apiHost).toBe("http://127.0.0.1:55321");
    expect(first.outcomes).toHaveLength(3);
    expect(first.outcomes.every((o) => o.authAction === "created")).toBe(true);
    expect(first.outcomes.every((o) => o.profileAction === "created")).toBe(
      true
    );
    expect(authUsers.size).toBe(3);
    expect(profiles.size).toBe(3);

    // Second run must reuse all 3 auth users and leave all 3 profiles unchanged
    const second = await bootstrapLocalUsers({
      apiUrl: "http://127.0.0.1:55321",
      client,
      users: specs,
    });

    expect(second.outcomes.every((o) => o.authAction === "existing")).toBe(true);
    expect(second.outcomes.every((o) => o.profileAction === "unchanged")).toBe(
      true
    );
    expect(authUsers.size).toBe(3);
    expect(profiles.size).toBe(3);
    expect(client.createAuthUser).toHaveBeenCalledTimes(3);
    expect(client.insertProfile).toHaveBeenCalledTimes(3);
    expect(client.updateProfile).not.toHaveBeenCalled();
  });

  it("reuses existing auth users, repairs missing/drifted profiles, and never touches unrelated profiles", async () => {
    const specs = loadLocalUserSpecsFromEnv(makeValidEnv());
    const unrelatedId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const existingOwnerId = "11111111-1111-4111-8111-111111111111";
    const existingCashierId = "22222222-2222-4222-8222-222222222222";

    const { client, authUsers, profiles } = createInMemoryBootstrapClient({
      users: [
        { id: unrelatedId, email: "other-staff@stockwise.local" },
        { id: existingOwnerId, email: "OWNER@stockwise.local" },
        { id: existingCashierId, email: "cashier@stockwise.local" },
      ],
      profiles: [
        {
          id: unrelatedId,
          full_name: "Unrelated Custom Staff",
          role: "production_staff",
          status: "inactive",
        },
        // Cashier profile drifted to inactive -> should be restored to active
        {
          id: existingCashierId,
          full_name: "Old Cashier Name",
          role: "cashier",
          status: "inactive",
        },
        // Owner has no profile row yet -> should be inserted
      ],
    });

    const result = await bootstrapLocalUsers({
      apiUrl: "http://localhost:55321",
      client,
      users: specs,
    });

    const byRole = new Map(result.outcomes.map((o) => [o.role, o]));
    expect(byRole.get("owner")).toMatchObject({
      userId: existingOwnerId,
      authAction: "existing",
      profileAction: "created",
    });
    expect(byRole.get("cashier")).toMatchObject({
      userId: existingCashierId,
      authAction: "existing",
      profileAction: "updated",
    });
    expect(byRole.get("production_staff")).toMatchObject({
      authAction: "created",
      profileAction: "created",
    });

    // Unrelated user and profile remain completely untouched
    expect(authUsers.has(unrelatedId)).toBe(true);
    expect(profiles.get(unrelatedId)).toEqual({
      id: unrelatedId,
      full_name: "Unrelated Custom Staff",
      role: "production_staff",
      status: "inactive",
    });
  });

  it("fails safely when Supabase Admin Auth or profile operations return an error", async () => {
    const specs: LocalSeedUserSpec[] = loadLocalUserSpecsFromEnv(makeValidEnv());
    const { client } = createInMemoryBootstrapClient();

    vi.mocked(client.insertProfile).mockResolvedValueOnce({
      error: "violates check constraint chk_profiles_full_name_length",
    });

    await expect(
      bootstrapLocalUsers({
        apiUrl: "http://127.0.0.1:55321",
        client,
        users: specs,
      })
    ).rejects.toThrow(/failed to insert profile for role "owner"/i);
  });
});
