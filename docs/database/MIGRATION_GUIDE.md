# StockWise — Database Migration, Testing & Type Generation Guide

This guide documents how to run local Supabase workflows, execute automated database tests, regenerate TypeScript database types, and safely deploy migrations to the hosted StockWise Supabase project.

> **Safety Rule:** Local commands operate only on your Docker-hosted local PostgreSQL instance. Remote commands target the hosted StockWise Supabase database and must **only** be executed by the project owner after reviewing SQL diffs and running a dry run.

---

## 1. Prerequisites & Supabase CLI Setup

StockWise installs the official Supabase CLI (`supabase`) as a project-local `devDependency` in `package.json` for reproducibility across machines:

```bash
# Install project dependencies (includes project-local Supabase CLI)
npm ci

# Verify local Supabase CLI version
npx supabase --version
```

- **Local Development Requirement:** Docker Desktop must be installed and **running** to start the local Supabase PostgreSQL stack (`npx supabase start`).
- **Configuration File & Local Port Range (`5532x`):** Supabase CLI v3.4+ initializes and reads `supabase/config.jsonc` (replacing legacy `config.toml`). Local Supabase ports are configured in the **`5532x`** range (instead of the default `5432x` range) to avoid Windows reserved port conflicts — preserve these ports in `supabase/config.jsonc`:
  - **API / PostgREST / Auth / Storage:** `http://127.0.0.1:55321` (`api.port: 55321`)
  - **PostgreSQL Database:** `127.0.0.1:55322` (`db.port: 55322`)
  - **Shadow Database:** `55320` (`db.shadow_port: 55320`)
  - **Supabase Studio:** `http://127.0.0.1:55323` (`studio.port: 55323`)
  - **Mailpit / Local SMTP UI:** `http://127.0.0.1:55324` (`local_smtp.port: 55324`)
  - **Analytics:** `55327` (`analytics.port: 55327`)
  - **Connection Pooler (disabled locally):** `55329` (`db.pooler.port: 55329`)
  - **Edge Runtime Inspector:** `8083` (`edge_runtime.inspector_port: 8083`)
- **Local Security Parity Settings in `supabase/config.jsonc`:**
  - `"auto_expose_new_tables": false` (mirrors hosted Data API explicit-grant requirement)
  - `"enable_signup": false` (matches closed staff-only account model)

---

## 2. LOCAL Commands (Safe — Local Docker Instance Only)

### Start & Check Local Supabase Stack

```bash
# Start local PostgreSQL, Auth, PostgREST, and Studio containers
npx supabase start

# Inspect local service URLs and status
npx supabase status
```

### Create a New Migration

```bash
# Generates supabase/migrations/<timestamp>_<description>.sql
npx supabase migration new add_example_change
```

### Apply Migrations Locally (Non-Destructive vs. Full Reset)

> **CRITICAL LOCAL DATA SAFETY RULE:**
> - Always use `npx supabase migration up --local` for routine local migration verification. It applies pending migrations incrementally and **preserves** `auth.users`, `public.profiles`, and local transactional data.
> - `npx supabase db reset` is **DESTRUCTIVE**: it wipes and recreates the entire local PostgreSQL database, permanently destroying all manually provisioned `auth.users`, `public.profiles`, and local test records (and `supabase/seed.sql` intentionally seeds zero auth accounts).
> - **Never** run `npx supabase db reset` automatically (including by AI agents or scripts) during routine feature verification without explicit user approval. Reserve it strictly for intentional clean-slate testing or ephemeral CI.
> - Whenever an intentional `npx supabase db reset` is approved and executed, immediately restore local dev accounts with `npm run seed:local-users` (see `docs/authentication/ACCOUNT_PROVISIONING.md`).

```bash
# PREFERRED (non-destructive): Apply pending local migrations while preserving auth.users, profiles, and data
npx supabase migration up --local

# DESTRUCTIVE (local only — explicit approval required): Wipe and recreate local DB,
# apply all migrations in order, and load supabase/seed.sql (master data only; 0 auth users)
npx supabase db reset

# Restore local dev auth accounts after an approved full reset
npm run seed:local-users
```

### Run Automated pgTAP Database Tests

```bash
# Executes all supabase/tests/*.sql test suites against the local database
npx supabase test db
```

The Phase 2A test suites verify **271 TAP assertions** across three suites:
- `supabase/tests/01_schema_and_constraints.test.sql` (98 assertions): exact 12 tables, PKs, FKs, RLS enabled on all 12 tables, duplicate codes/recipes rejected, invalid roles rejected, negative stock/values rejected, zero-stock-zero-value invariant, `base_unit` dependency protection (positive & negative), explicit finite numeric checks (`NaN`/`Infinity` rejected), NULL-safe movement reference matrix (positive & negative), historical record immutability on all 6 historical tables, and master-data `ON DELETE RESTRICT` protection.
- `supabase/tests/02_rls_and_security.test.sql` (90 assertions): `anon` denied across all 12 tables and all 8 operational views, authenticated user without profile denied, inactive users denied, role escalation denied, cashier & production staff isolation, financial column revocation (`42501`), direct stock/ledger/transaction writes denied, owner `base_unit` lock enforcement, owner financial access verified, and `service_role` least-privilege hardening (`TRUNCATE` and historical `UPDATE`/`DELETE` denied while retaining legitimate admin provisioning).
- `supabase/tests/03_function_privileges_and_auth.test.sql` (83 assertions): verifies `search_path=""` and zero `PUBLIC`/`anon` `EXECUTE` across all `SECURITY DEFINER` functions, trigger-function privilege denial for `authenticated`, full runtime fail-closed matrix for all 4 role helpers and all 8 owner financial functions across all roles/states, RLS policy preservation, and 3 conditional checks for Supabase-managed `public.rls_auto_enable()` (explicitly marked `# skip` locally where the hosted-managed function is absent).

### Regenerate TypeScript Database Types

Run after **every** local migration change so `src/types/database.ts` stays synchronized with PostgreSQL:

**Windows PowerShell (UTF-8 safe):**
```powershell
npx supabase gen types typescript --local | Out-File -Encoding utf8 src/types/database.ts
```

**macOS / Linux:**
```bash
npx supabase gen types typescript --local > src/types/database.ts
```

After regenerating, run application validation (`npx tsc --noEmit`, `npm run lint`, `npm run build`).

### Stop Local Supabase Stack

```bash
npx supabase stop
```

---

## 3. REMOTE Commands (Hosted StockWise Project — Explicit Owner Approval Only)

> **WARNING:** Never run remote commands automatically from scripts or CI without review. Never apply `supabase/seed.sql` to the hosted database.

### Step 1: Authenticate & Link Hosted Project

```bash
# Log in to Supabase CLI (opens browser / prompts token)
npx supabase login

# Link local workspace to the hosted StockWise project (Asia-Pacific)
# Obtain <project-ref> from Supabase Dashboard -> Project Settings -> General
npx supabase link --project-ref <your-project-ref>
```

### Step 2: Dry Run Remote Migrations (Mandatory Before Push)

```bash
# Inspect exact SQL migrations that would be applied without executing them
npx supabase db push --dry-run
```

Verify:
1. Only the reviewed migrations in `supabase/migrations/` are listed.
2. No destructive drops or unintended schema changes appear.
3. Local `supabase/seed.sql` is **not** included (`db push` does not push `seed.sql` unless `--include-seed` is explicitly passed — do **not** pass `--include-seed`).

### Step 3: Apply Migrations to Hosted Project (After Approval)

```bash
# Apply reviewed migrations to the linked hosted Supabase database
npx supabase db push
```

### Step 4: Verify Hosted Database State

```bash
# Confirm local and remote migration history match
npx supabase migration list
```

Also verify in Supabase Dashboard → **Database → Advisors (Security Advisor)** that:
- All 12 tables have RLS enabled and zero `security_definer_view` or exposed-table warnings exist.
- After pushing Migration 5 (`20261125000005_security_advisor_hardening.sql`), rescan Security Advisor and confirm `public.rls_auto_enable()` no longer grants `EXECUTE` to `PUBLIC`, `anon`, or `authenticated`, while confirming automatic RLS still enables on newly created tables (only the documented intentional `SECURITY DEFINER` application functions in `DATABASE_SECURITY.md` should remain).

---

## 4. Safe Migration Recovery Procedures

1. **Never edit an already-applied remote migration file.** Always create a new forward-fix migration (`npx supabase migration new fix_...`) to correct schema, constraint, or policy issues so migration histories stay deterministic across all environments.
2. **Take a backup/snapshot before risky production migrations** (via Supabase Dashboard Backups or `pg_dump --schema-only` / logical backup).
3. **Never run `supabase db reset` against a remote database.** `db reset` is strictly for local development.
4. **Resolving migration history drift:** Only after inspecting `npx supabase migration list` and confirming exact database state, use `npx supabase migration repair --status applied <version>` or `--status reverted <version>` to reconcile history — never blindly overwrite remote state.

---

## 5. Recommended Future Database CI Extensions (Not Yet Enabled)

Current GitHub Actions CI (`.github/workflows/ci.yml`) intentionally runs without private Supabase credentials. In a future CI refinement phase, consider adding a dedicated **local-container** database validation job on `ubuntu-latest` (still requiring **zero** hosted Supabase secrets):
1. Start ephemeral local Supabase via `npx supabase start` (Docker is pre-installed on GitHub-hosted Linux runners).
2. Apply migrations (`npx supabase db reset`).
3. Run pgTAP test suites (`npx supabase test db`).
4. Verify `src/types/database.ts` matches `npx supabase gen types typescript --local` (`git diff --exit-code src/types/database.ts`).
