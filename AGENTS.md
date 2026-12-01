<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Local Supabase Database Safety Rules

- **Preferred local migration command:** Use `npx supabase migration up --local` to apply pending migrations incrementally while preserving local `auth.users`, `public.profiles`, and test data.
- **Destructive reset warning:** `npx supabase db reset` is **DESTRUCTIVE** — it wipes and recreates the entire local PostgreSQL database, destroying all `auth.users`, `public.profiles`, and transactional data.
- **No automatic resets:** AI agents and developers must **never** run `npx supabase db reset` automatically during routine feature verification without explicit user approval.
- **Clean-slate resets only:** Reserve `npx supabase db reset` strictly for intentional clean-slate testing or ephemeral CI environments.
- **Post-reset account restoration:** After any approved `npx supabase db reset`, restore local development accounts via `npm run seed:local-users` (see `docs/authentication/ACCOUNT_PROVISIONING.md`).
