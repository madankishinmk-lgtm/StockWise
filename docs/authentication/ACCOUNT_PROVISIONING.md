# StockWise — Initial Owner & Staff Account Provisioning Guide

StockWise intentionally disables public self-registration (`enable_signup: false` locally and disabled in hosted Supabase Auth) and revokes client-side `INSERT` and role/status `UPDATE` on `public.profiles`.

All staff accounts — starting with the first **Owner / Administrator** account — must be provisioned through a trusted administrative workflow.

> **Security Notice:** Never commit real email addresses, passwords, or service-role keys to Git, source code, scripts, or documentation.

---

## 1. Local Development Provisioning (Local Supabase Stack — Ports `55321`–`55323`)

Use one of the two procedures below to provision fictional local test accounts on your local Docker Supabase stack (`127.0.0.1:55321`–`55323`).

> **Persistence Note:** Use `npx supabase migration up --local` for routine local migrations so your local `auth.users` and `public.profiles` remain intact. If an intentional `npx supabase db reset` is approved and executed, all local auth accounts are wiped — re-run `npm run seed:local-users` to restore them.

### Option A (Recommended): Automated Idempotent Local Bootstrap (`npm run seed:local-users`)

1. Copy `.env.local.users.example` to `.env.local.users` (`.env.local.users` is gitignored via `.env*` — **never** commit it):
   ```powershell
   Copy-Item .env.local.users.example .env.local.users
   ```
2. Edit `.env.local.users` and replace the placeholder local passwords (and optionally emails/names) for the three local dev roles (`owner`, `cashier`, `production_staff`).
3. Confirm your local Supabase stack is running (`npx supabase status`), then run:
   ```powershell
   npm run seed:local-users
   ```
4. **Safety Guarantees:**
   - Strictly refuses any non-loopback/hosted Supabase URL (`127.0.0.1`, `localhost`, or `::1` only).
   - Idempotent: reuses existing Auth users by email, never creates duplicates, never deletes users, and never modifies unrelated profiles.
   - Never prints passwords, service-role keys, or tokens.

### Option B (Manual): Local Supabase Studio (Port `55323`)

### Step 1: Confirm Local Stack Is Running
```powershell
npx supabase status
```
Ensure `.env.local` points to your local `API_URL` (`http://127.0.0.1:55321`) and local `ANON_KEY` when testing locally.

### Step 2: Create the Auth User in Local Supabase Studio
1. Open local Supabase Studio at `http://127.0.0.1:55323`.
2. Navigate to **Authentication → Users → Add user → Create new user**.
3. Enter a fictional local email (e.g., `owner@stockwise.local`), a strong local password, and enable **Auto Confirm User**.
4. Copy the generated user **UUID** (`id`).

### Step 3: Insert the Matching Active Profile in SQL Editor
In local Supabase Studio → **SQL Editor**, run (replacing `<USER_UUID>` and `<FULL_NAME>`):

```sql
INSERT INTO public.profiles (id, full_name, role, status)
VALUES (
  '<USER_UUID>'::uuid,
  '<FULL_NAME>',
  'owner'::public.user_role,
  'active'::public.account_status
);
```

To create additional local test accounts for RBAC testing, repeat Steps 2–3 using `'production_staff'::public.user_role` or `'cashier'::public.user_role`.

### Step 4: Verify Profile Creation
```sql
SELECT id, full_name, role, status, created_at
FROM public.profiles
ORDER BY created_at DESC;
```

---

## 2. Hosted Supabase Initial Owner Provisioning (Manual Owner Procedure Only)

Perform these steps manually in the hosted StockWise Supabase Dashboard **only** after verifying hosted migrations (Migrations 1–5) are synchronized.

### Step 1: Confirm Public Self-Registration Is Disabled
1. Open the hosted StockWise project in **Supabase Dashboard**.
2. Go to **Authentication → Sign In / Providers → Email** (or **Authentication → Settings**).
3. Ensure **Email** provider is enabled and **Allow new users to sign up** is **OFF** (disabled).

### Step 2: Create the Initial Owner Auth Account
1. Go to **Authentication → Users → Add user → Create new user**.
2. Enter the owner's email address and a strong, unique password.
3. Check **Auto Confirm User** so the owner can sign in immediately without SMTP configuration.
4. Click **Create user** and copy the new user's **UUID**.

### Step 3: Create the Active Owner Profile in `public.profiles`
1. Open **SQL Editor** in the hosted Supabase Dashboard.
2. Execute the following parameterized statement (substituting the copied UUID and owner name):

```sql
INSERT INTO public.profiles (id, full_name, role, status)
VALUES (
  '<OWNER_USER_UUID>'::uuid,
  '<OWNER_FULL_NAME>',
  'owner'::public.user_role,
  'active'::public.account_status
);
```

3. Verify the row exists and has `role = 'owner'` and `status = 'active'`:

```sql
SELECT id, full_name, role, status
FROM public.profiles
WHERE id = '<OWNER_USER_UUID>'::uuid;
```

---

## 3. Deactivating a Staff Account (Never Delete Historical Users)

Because `public.profiles.id` is referenced by historical audit trails with `ON DELETE RESTRICT`, **never** delete a staff profile or `auth.users` row with activity. Instead, deactivate the account:

```sql
UPDATE public.profiles
SET status = 'inactive'::public.account_status
WHERE id = '<STAFF_USER_UUID>'::uuid;
```

Deactivation takes effect immediately on the user's next HTTP request: RLS hides the profile and all protected data, and the application redirects the user to `/access-unavailable`.
