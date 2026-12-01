/**
 * StockWise — Local-Only Idempotent Authentication Account Bootstrap
 *
 * Provisions local development accounts (Owner, Cashier, Production Staff)
 * and their matching active `public.profiles` rows on the local Docker
 * Supabase stack ONLY.
 *
 * STRICT SAFETY GUARANTEES:
 * - Reuses `assertLocalSupabaseUrl` & `loadLocalSupabaseConfig` from
 *   `tests/setup/local-supabase-config.ts`.
 * - Strictly refuses any non-loopback or hosted Supabase URL.
 * - Reads credentials from gitignored `.env.local.users` (or env vars).
 * - Never hardcodes real credentials and never prints passwords or keys.
 * - Idempotent: reuses existing auth users by email, never creates duplicates,
 *   never deletes users, and never overwrites unrelated profiles.
 */

import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/types/database";
import type * as LocalSupabaseConfigModule from "../tests/setup/local-supabase-config";

const requireFromHere = createRequire(import.meta.url);
const {
  assertLocalSupabaseUrl,
  loadLocalSupabaseConfig,
} = requireFromHere(
  "../tests/setup/local-supabase-config.ts"
) as typeof LocalSupabaseConfigModule;

export const LOCAL_USER_ROLES = [
  "owner",
  "production_staff",
  "cashier",
] as const;

export type LocalUserRole = (typeof LOCAL_USER_ROLES)[number];

export interface LocalSeedUserSpec {
  key: "owner" | "cashier" | "production";
  email: string;
  password: string;
  fullName: string;
  role: LocalUserRole;
  status: "active";
}

export interface ExistingAuthUser {
  id: string;
  email?: string | null;
}

export interface ExistingProfileRow {
  id: string;
  full_name: string;
  role: string;
  status: string;
}

export interface LocalAuthBootstrapClient {
  listAuthUsers(page: number, perPage: number): Promise<{
    users: ExistingAuthUser[];
    error: string | null;
  }>;
  createAuthUser(input: {
    email: string;
    password: string;
  }): Promise<{
    userId: string | null;
    error: string | null;
  }>;
  getProfileById(userId: string): Promise<{
    profile: ExistingProfileRow | null;
    error: string | null;
  }>;
  insertProfile(input: {
    id: string;
    full_name: string;
    role: LocalUserRole;
    status: "active";
  }): Promise<{ error: string | null }>;
  updateProfile(input: {
    id: string;
    full_name: string;
    role: LocalUserRole;
    status: "active";
  }): Promise<{ error: string | null }>;
}

export interface BootstrapAccountOutcome {
  role: LocalUserRole;
  email: string;
  userId: string;
  authAction: "created" | "existing";
  profileAction: "created" | "updated" | "unchanged";
}

export interface BootstrapLocalUsersOptions {
  apiUrl: string;
  client: LocalAuthBootstrapClient;
  users: readonly LocalSeedUserSpec[];
  envSupabaseUrl?: string;
}

export interface BootstrapLocalUsersResult {
  apiHost: string;
  outcomes: BootstrapAccountOutcome[];
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_LOCAL_PASSWORD_LENGTH = 8;
const MAX_FULL_NAME_LENGTH = 120;
const LIST_USERS_PAGE_SIZE = 200;
const MAX_LIST_USERS_PAGES = 50;

const ACCOUNT_ENV_DEFINITIONS: ReadonlyArray<{
  key: LocalSeedUserSpec["key"];
  role: LocalUserRole;
  emailVar: string;
  passwordVar: string;
  nameVar: string;
}> = [
  {
    key: "owner",
    role: "owner",
    emailVar: "LOCAL_SEED_OWNER_EMAIL",
    passwordVar: "LOCAL_SEED_OWNER_PASSWORD",
    nameVar: "LOCAL_SEED_OWNER_NAME",
  },
  {
    key: "cashier",
    role: "cashier",
    emailVar: "LOCAL_SEED_CASHIER_EMAIL",
    passwordVar: "LOCAL_SEED_CASHIER_PASSWORD",
    nameVar: "LOCAL_SEED_CASHIER_NAME",
  },
  {
    key: "production",
    role: "production_staff",
    emailVar: "LOCAL_SEED_PRODUCTION_EMAIL",
    passwordVar: "LOCAL_SEED_PRODUCTION_PASSWORD",
    nameVar: "LOCAL_SEED_PRODUCTION_NAME",
  },
];

export function isValidLocalUserRole(value: unknown): value is LocalUserRole {
  return (
    typeof value === "string" &&
    (LOCAL_USER_ROLES as readonly string[]).includes(value)
  );
}

/**
 * Enforces that a target Supabase URL is strictly local loopback.
 * Reuses `assertLocalSupabaseUrl` from `tests/setup/local-supabase-config.ts`.
 */
export function assertBootstrapLocalUrl(rawUrl: string): URL {
  if (typeof rawUrl !== "string" || rawUrl.trim().length === 0) {
    throw new Error(
      "Local auth bootstrap aborted: Supabase URL is missing. Only local loopback instances are permitted."
    );
  }

  let parsed: URL;
  try {
    parsed = assertLocalSupabaseUrl(rawUrl.trim());
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Local auth bootstrap aborted: ${message.replace(/^Local Supabase integration test aborted:\s*/i, "")}`
    );
  }

  const host = parsed.hostname.toLowerCase();
  if (host.endsWith(".supabase.co") || host.endsWith(".supabase.in")) {
    throw new Error(
      "Local auth bootstrap aborted: hosted Supabase URLs are strictly prohibited."
    );
  }

  return parsed;
}

/**
 * Parses a simple `.env` file format (`KEY=VALUE`, ignoring comments and blank lines).
 */
export function parseEnvFileContent(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }

    if (key.length > 0) {
      result[key] = value;
    }
  }

  return result;
}

/**
 * Validates a single local seed account against StockWise auth and `public.profiles` rules.
 * Never includes password values in error messages.
 */
export function validateLocalSeedUserSpec(spec: {
  key: string;
  email: unknown;
  password: unknown;
  fullName: unknown;
  role: unknown;
  status: unknown;
}): LocalSeedUserSpec {
  if (
    spec.key !== "owner" &&
    spec.key !== "cashier" &&
    spec.key !== "production"
  ) {
    throw new Error(
      `Local auth bootstrap aborted: invalid account key "${spec.key}".`
    );
  }

  if (!isValidLocalUserRole(spec.role)) {
    throw new Error(
      `Local auth bootstrap aborted: invalid profile role "${String(spec.role)}" for account "${spec.key}". Allowed roles: ${LOCAL_USER_ROLES.join(", ")}.`
    );
  }

  if (spec.status !== "active") {
    throw new Error(
      `Local auth bootstrap aborted: account "${spec.key}" must have status "active" (received "${String(spec.status)}").`
    );
  }

  const email =
    typeof spec.email === "string" ? spec.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !SIMPLE_EMAIL_REGEX.test(email)) {
    throw new Error(
      `Local auth bootstrap aborted: invalid email format for "${spec.key}" account.`
    );
  }

  const fullName =
    typeof spec.fullName === "string" ? spec.fullName.trim() : "";
  if (fullName.length < 1 || fullName.length > MAX_FULL_NAME_LENGTH) {
    throw new Error(
      `Local auth bootstrap aborted: full name for "${spec.key}" must be between 1 and ${MAX_FULL_NAME_LENGTH} characters.`
    );
  }

  const password = typeof spec.password === "string" ? spec.password : "";
  if (password.trim().length < MIN_LOCAL_PASSWORD_LENGTH) {
    throw new Error(
      `Local auth bootstrap aborted: password for "${spec.key}" must be at least ${MIN_LOCAL_PASSWORD_LENGTH} characters.`
    );
  }

  if (/^CHANGE_ME/i.test(password.trim())) {
    throw new Error(
      `Local auth bootstrap aborted: placeholder password detected for "${spec.key}". Update .env.local.users with a local-only password.`
    );
  }

  return {
    key: spec.key,
    email,
    password,
    fullName,
    role: spec.role,
    status: "active",
  };
}

/**
 * Loads and validates the 3 required local dev user specs from an env dictionary.
 */
export function loadLocalUserSpecsFromEnv(
  env: Record<string, string | undefined>
): LocalSeedUserSpec[] {
  const missingVars: string[] = [];

  for (const def of ACCOUNT_ENV_DEFINITIONS) {
    if (!env[def.emailVar]?.trim()) missingVars.push(def.emailVar);
    if (!env[def.passwordVar]?.trim()) missingVars.push(def.passwordVar);
    if (!env[def.nameVar]?.trim()) missingVars.push(def.nameVar);
  }

  if (missingVars.length > 0) {
    throw new Error(
      `Local auth bootstrap aborted: missing required local user configuration (${missingVars.join(", ")}). Copy .env.local.users.example to .env.local.users and set local-only values.`
    );
  }

  const specs: LocalSeedUserSpec[] = [];
  const seenEmails = new Set<string>();

  for (const def of ACCOUNT_ENV_DEFINITIONS) {
    const validated = validateLocalSeedUserSpec({
      key: def.key,
      email: env[def.emailVar],
      password: env[def.passwordVar],
      fullName: env[def.nameVar],
      role: def.role,
      status: "active",
    });

    if (seenEmails.has(validated.email)) {
      throw new Error(
        `Local auth bootstrap aborted: duplicate email "${validated.email}" configured across multiple roles.`
      );
    }
    seenEmails.add(validated.email);
    specs.push(validated);
  }

  return specs;
}

/**
 * Idempotently provisions local auth users and active `public.profiles` rows.
 * Never deletes users and never touches unrelated profiles.
 */
export async function bootstrapLocalUsers(
  options: BootstrapLocalUsersOptions
): Promise<BootstrapLocalUsersResult> {
  const parsedApiUrl = assertBootstrapLocalUrl(options.apiUrl);

  if (options.envSupabaseUrl && options.envSupabaseUrl.trim().length > 0) {
    assertBootstrapLocalUrl(options.envSupabaseUrl);
  }

  if (options.users.length === 0) {
    throw new Error(
      "Local auth bootstrap aborted: at least one local user specification is required."
    );
  }

  const validatedUsers: LocalSeedUserSpec[] = [];
  const seenEmails = new Set<string>();
  for (const user of options.users) {
    const validated = validateLocalSeedUserSpec(user);
    if (seenEmails.has(validated.email)) {
      throw new Error(
        `Local auth bootstrap aborted: duplicate email "${validated.email}" in user specifications.`
      );
    }
    seenEmails.add(validated.email);
    validatedUsers.push(validated);
  }

  // Load existing auth users across all pages so we never create duplicates.
  const existingUsersByEmail = new Map<string, string>();
  for (let page = 1; page <= MAX_LIST_USERS_PAGES; page++) {
    const { users, error } = await options.client.listAuthUsers(
      page,
      LIST_USERS_PAGE_SIZE
    );
    if (error) {
      throw new Error(
        `Local auth bootstrap aborted: failed to list existing auth users (page ${page}): ${error}`
      );
    }

    for (const existing of users) {
      if (typeof existing.email === "string" && existing.email.trim().length > 0) {
        existingUsersByEmail.set(existing.email.trim().toLowerCase(), existing.id);
      }
    }

    if (users.length < LIST_USERS_PAGE_SIZE) {
      break;
    }
  }

  const outcomes: BootstrapAccountOutcome[] = [];

  for (const spec of validatedUsers) {
    let userId = existingUsersByEmail.get(spec.email);
    let authAction: "created" | "existing";

    if (userId) {
      authAction = "existing";
    } else {
      const created = await options.client.createAuthUser({
        email: spec.email,
        password: spec.password,
      });

      if (created.error || !created.userId) {
        throw new Error(
          `Local auth bootstrap aborted: failed to create auth user for role "${spec.role}": ${created.error ?? "missing user id"}`
        );
      }

      userId = created.userId;
      existingUsersByEmail.set(spec.email, userId);
      authAction = "created";
    }

    const { profile, error: profileReadError } =
      await options.client.getProfileById(userId);
    if (profileReadError) {
      throw new Error(
        `Local auth bootstrap aborted: failed to inspect profile for role "${spec.role}": ${profileReadError}`
      );
    }

    let profileAction: "created" | "updated" | "unchanged";
    if (!profile) {
      const { error: insertError } = await options.client.insertProfile({
        id: userId,
        full_name: spec.fullName,
        role: spec.role,
        status: spec.status,
      });
      if (insertError) {
        throw new Error(
          `Local auth bootstrap aborted: failed to insert profile for role "${spec.role}": ${insertError}`
        );
      }
      profileAction = "created";
    } else if (
      profile.full_name === spec.fullName &&
      profile.role === spec.role &&
      profile.status === spec.status
    ) {
      profileAction = "unchanged";
    } else {
      const { error: updateError } = await options.client.updateProfile({
        id: userId,
        full_name: spec.fullName,
        role: spec.role,
        status: spec.status,
      });
      if (updateError) {
        throw new Error(
          `Local auth bootstrap aborted: failed to update profile for role "${spec.role}": ${updateError}`
        );
      }
      profileAction = "updated";
    }

    outcomes.push({
      role: spec.role,
      email: spec.email,
      userId,
      authAction,
      profileAction,
    });
  }

  return {
    apiHost: parsedApiUrl.origin,
    outcomes,
  };
}

function createSupabaseBootstrapClient(
  apiUrl: string,
  serviceRoleKey: string
): LocalAuthBootstrapClient {
  assertBootstrapLocalUrl(apiUrl);

  const adminClient = createClient<Database>(apiUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  return {
    async listAuthUsers(page: number, perPage: number) {
      const { data, error } = await adminClient.auth.admin.listUsers({
        page,
        perPage,
      });
      return {
        users: (data?.users ?? []).map((u) => ({ id: u.id, email: u.email })),
        error: error ? error.message : null,
      };
    },
    async createAuthUser(input: { email: string; password: string }) {
      const { data, error } = await adminClient.auth.admin.createUser({
        email: input.email,
        password: input.password,
        email_confirm: true,
      });
      return {
        userId: data?.user?.id ?? null,
        error: error ? error.message : null,
      };
    },
    async getProfileById(userId: string) {
      const { data, error } = await adminClient
        .from("profiles")
        .select("id, full_name, role, status")
        .eq("id", userId)
        .maybeSingle();
      return {
        profile: data ?? null,
        error: error ? error.message : null,
      };
    },
    async insertProfile(input) {
      const { error } = await adminClient.from("profiles").insert(input);
      return { error: error ? error.message : null };
    },
    async updateProfile(input) {
      const { error } = await adminClient
        .from("profiles")
        .update({
          full_name: input.full_name,
          role: input.role,
          status: input.status,
        })
        .eq("id", input.id);
      return { error: error ? error.message : null };
    },
  };
}

function readOptionalEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) {
    return {};
  }
  return parseEnvFileContent(fs.readFileSync(filePath, "utf8"));
}

async function main(): Promise<void> {
  const cwd = process.cwd();
  const usersFilePath = process.env.LOCAL_SEED_USERS_FILE
    ? path.resolve(cwd, process.env.LOCAL_SEED_USERS_FILE)
    : path.join(cwd, ".env.local.users");

  const fileEnv = readOptionalEnvFile(usersFilePath);
  const appLocalEnv = readOptionalEnvFile(path.join(cwd, ".env.local"));

  // Process env overrides file env so CI/local shells can override explicitly if needed.
  const mergedEnv: Record<string, string | undefined> = {
    ...fileEnv,
    ...process.env,
  };

  // Validate NEXT_PUBLIC_SUPABASE_URL if configured in .env.local or process.env.
  const configuredAppUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? appLocalEnv.NEXT_PUBLIC_SUPABASE_URL;
  if (configuredAppUrl && configuredAppUrl.trim().length > 0) {
    assertBootstrapLocalUrl(configuredAppUrl);
  }

  const userSpecs = loadLocalUserSpecsFromEnv(mergedEnv);
  const localSupabase = loadLocalSupabaseConfig();
  assertBootstrapLocalUrl(localSupabase.apiUrl);

  const client = createSupabaseBootstrapClient(
    localSupabase.apiUrl,
    localSupabase.serviceRoleKey
  );

  const result = await bootstrapLocalUsers({
    apiUrl: localSupabase.apiUrl,
    envSupabaseUrl: configuredAppUrl,
    client,
    users: userSpecs,
  });

  console.log(`StockWise local auth bootstrap complete (${result.apiHost}):`);
  for (const item of result.outcomes) {
    console.log(
      `- [${item.role}] ${item.email} | auth: ${item.authAction} | profile: ${item.profileAction}`
    );
  }
}

const isDirectExecution =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  main().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(message);
    process.exit(1);
  });
}
