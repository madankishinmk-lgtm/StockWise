/**
 * StockWise — Local-Only Supabase Integration Configuration Loader
 *
 * Strictly enforces fail-closed validation for `npm run test:integration`:
 * - Fails clearly when local Supabase CLI status is unavailable or malformed.
 * - Rejects any non-local hostname so integration tests and cleanup can NEVER
 *   target hosted Supabase.
 * - Never prints actual keys or secrets in error messages.
 */

import { execFileSync } from "node:child_process";

export interface LocalSupabaseConfig {
  apiUrl: string;
  anonKey: string;
  serviceRoleKey: string;
}

interface RawSupabaseStatus {
  API_URL?: unknown;
  ANON_KEY?: unknown;
  SERVICE_ROLE_KEY?: unknown;
}

const ALLOWED_LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export function assertLocalSupabaseUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(
      "Local Supabase integration test aborted: API_URL is not a valid URL."
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Local Supabase integration test aborted: unsupported protocol "${parsed.protocol}".`
    );
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_LOCAL_HOSTS.has(host)) {
    throw new Error(
      `Local Supabase integration test aborted: refusing non-local endpoint host "${host}". Integration tests may run against local loopback hosts only.`
    );
  }

  return parsed;
}

export function parseLocalSupabaseStatusOutput(
  rawStdout: string
): LocalSupabaseConfig {
  const trimmed = rawStdout.trim();
  const jsonStart = trimmed.indexOf("{");
  const jsonEnd = trimmed.lastIndexOf("}");

  if (jsonStart === -1 || jsonEnd === -1 || jsonEnd <= jsonStart) {
    throw new Error(
      "Local Supabase integration test failed: `npx supabase status -o json` did not return valid JSON. Start Docker Desktop and run `npx supabase start`."
    );
  }

  let parsed: RawSupabaseStatus;
  try {
    parsed = JSON.parse(trimmed.slice(jsonStart, jsonEnd + 1)) as RawSupabaseStatus;
  } catch {
    throw new Error(
      "Local Supabase integration test failed: unable to parse JSON output from `npx supabase status -o json`."
    );
  }

  const missingFields: string[] = [];
  if (typeof parsed.API_URL !== "string" || parsed.API_URL.trim().length === 0) {
    missingFields.push("API_URL");
  }
  if (typeof parsed.ANON_KEY !== "string" || parsed.ANON_KEY.trim().length === 0) {
    missingFields.push("ANON_KEY");
  }
  if (
    typeof parsed.SERVICE_ROLE_KEY !== "string" ||
    parsed.SERVICE_ROLE_KEY.trim().length === 0
  ) {
    missingFields.push("SERVICE_ROLE_KEY");
  }

  if (missingFields.length > 0) {
    throw new Error(
      `Local Supabase integration test failed: missing required status fields (${missingFields.join(", ")}). Ensure the local Supabase stack is running via \`npx supabase start\`.`
    );
  }

  const apiUrl = (parsed.API_URL as string).trim();
  assertLocalSupabaseUrl(apiUrl);

  return {
    apiUrl,
    anonKey: (parsed.ANON_KEY as string).trim(),
    serviceRoleKey: (parsed.SERVICE_ROLE_KEY as string).trim(),
  };
}

export function loadLocalSupabaseConfig(): LocalSupabaseConfig {
  let stdout: string;
  try {
    const command = process.platform === "win32" ? "npx.cmd" : "npx";
    stdout = execFileSync(command, ["supabase", "status", "-o", "json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32",
    });
  } catch (err) {
    const code =
      err && typeof err === "object" && "status" in err
        ? String((err as { status: unknown }).status)
        : "unknown";
    throw new Error(
      `Local Supabase integration test failed: \`npx supabase status -o json\` exited with code ${code}. Start Docker Desktop and run \`npx supabase start\` before executing \`npm run test:integration\`.`
    );
  }

  return parseLocalSupabaseStatusOutput(stdout);
}
