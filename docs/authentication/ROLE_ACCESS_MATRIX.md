# StockWise — Role-Based Access Control (RBAC) Matrix

This document defines the authoritative route, UI, server-action, and database permissions enforced across StockWise's three standardized database roles (`public.user_role`):

- `owner` — **Owner / Administrator**
- `production_staff` — **Production Staff**
- `cashier` — **Cashier**

Unknown roles, missing profiles, inactive accounts (`status = 'inactive'`), and unauthenticated requests **always fail closed**.

---

## 1. Application Route Access Matrix

Enforced centrally in `src/lib/auth/roles.ts` (`ROUTE_PERMISSIONS`) and independently on every route via `requireRouteAccess(...)` in `src/lib/auth/server.ts`.

| Route | Unauthenticated | Missing / Inactive Profile | `owner` (active) | `production_staff` (active) | `cashier` (active) |
|---|---|---|---|---|---|
| `/login` | Allowed | Redirects to `/access-unavailable` | Redirects to `/dashboard` (or safe `next`) | Redirects to `/dashboard` (or safe `next`) | Redirects to `/dashboard` (or safe `next`) |
| `/access-unavailable` | Shows Sign In link | Allowed (shows Sign Out button) | Redirects to `/dashboard` | Redirects to `/dashboard` | Redirects to `/dashboard` |
| `/dashboard` | Redirect → `/login` | Redirect → `/access-unavailable` | Allowed (Financial + Operational placeholders) | Allowed (Operational placeholders only) | Allowed (Sales & Active Product placeholders only) |
| `/ingredients` | Redirect → `/login` | Redirect → `/access-unavailable` | Allowed | Allowed (read scope in DB) | **Denied** (`<AccessDeniedState />`) |
| `/products` | Redirect → `/login` | Redirect → `/access-unavailable` | Allowed | Allowed (read scope in DB) | Allowed (active products only in DB) |
| `/recipes` | Redirect → `/login` | Redirect → `/access-unavailable` | Allowed | Allowed (read scope in DB) | **Denied** (`<AccessDeniedState />`) |
| `/production` | Redirect → `/login` | Redirect → `/access-unavailable` | Allowed | Allowed | **Denied** (`<AccessDeniedState />`) |
| `/sales` | Redirect → `/login` | Redirect → `/access-unavailable` | Allowed | **Denied** (`<AccessDeniedState />`) | Allowed (own sales only in DB) |
| `/reports` | Redirect → `/login` | Redirect → `/access-unavailable` | Allowed (Owner only) | **Denied** (`<AccessDeniedState />`) | **Denied** (`<AccessDeniedState />`) |
| `/users` | Redirect → `/login` | Redirect → `/access-unavailable` | Allowed (Owner only) | **Denied** (`<AccessDeniedState />`) | **Denied** (`<AccessDeniedState />`) |

---

## 2. Dashboard Financial Data Isolation

- **`owner`:** Authorized to view Revenue (IDR), Estimated Gross Profit (Revenue minus recorded COGS, excluding operating expenses), Low-Stock Ingredients, Finished-Product Stock, and Recent Transactions placeholders.
- **`production_staff`:** Sees Low-Stock Ingredients, Finished-Product Stock, and Production Batches placeholders only. Financial KPI cards and sales sections are **never rendered** and financial queries are **never executed**.
- **`cashier`:** Sees Available Finished Products and Your Sales Transactions placeholders only. Financial KPI cards (Revenue, COGS, Estimated Gross Profit) and raw ingredient sections are **never rendered**.

---

## 3. Server-Side & Database Enforcement Summary

| Enforcement Mechanism | Responsibility |
|---|---|
| `src/proxy.ts` | Cookie refresh + redirects unauthenticated users away from protected routes. |
| `requireActiveProfile()` (`(app)/layout.tsx`) | Verifies `auth.getUser()` + active `public.profiles` row before rendering the shell. |
| `requireRouteAccess(route)` (every page) | Independently enforces `ROUTE_PERMISSIONS` on direct URL navigation; renders `<AccessDeniedState />` without loading unauthorized content. |
| `assertAllowedRoles(roles)` (Server Actions / future services) | Throws `AuthorizationError` (`UNCONFIGURED`, `UNAUTHENTICATED`, `PROFILE_UNAVAILABLE`, `FORBIDDEN`) on unauthorized mutations or service calls. |
| PostgreSQL RLS & Column-Level Grants (Phase 2A) | Enforces row-level isolation, revokes financial columns (`total_value`, `unit_cost_snapshot`, `total_cogs`, `line_cogs`, etc.) from `authenticated`, and restricts `get_owner_*()` RPCs to active owners (`42501`). |

> **Security Rule:** Hiding navigation items in `Sidebar.tsx` (`filterNavigationForRole`) is strictly a UX convenience, never a security boundary. Client-editable `auth.users.user_metadata` is never used for authorization.
