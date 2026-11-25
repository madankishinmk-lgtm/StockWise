-- =============================================================================
-- StockWise Phase 2A — Migration 5: Hosted Security Advisor Function Hardening
-- =============================================================================
-- Purpose:
--   Hardens execution privileges on the Supabase-managed automatic-RLS event
--   trigger function `public.rls_auto_enable()` (present on hosted Supabase
--   projects when "Enable RLS on new tables automatically" is enabled).
--
-- Safeguards:
--   - Checks whether 0-argument `public.rls_auto_enable()` exists first so
--     environments without the managed function (e.g., local Supabase) succeed
--     cleanly without error.
--   - Verifies that `public.rls_auto_enable()` is genuinely an `event_trigger`
--     function before revoking any privileges.
--   - Revokes unnecessary EXECUTE privileges from PUBLIC, anon, and
--     authenticated without dropping, altering, or replacing the function or
--     its event trigger.
--   - Preserves automatic RLS enablement for newly created tables.
--   - Does NOT silently catch or suppress unexpected permission errors.
--   - Preserves all 12 intentional SECURITY DEFINER application functions
--     (4 non-recursive RLS role helpers + 8 fail-closed owner financial
--     accessor functions) and 3 trigger-internal functions untouched.
-- =============================================================================

DO $$
DECLARE
  v_func_oid oid;
  v_rettype regtype;
BEGIN
  SELECT p.oid, p.prorettype::regtype
  INTO v_func_oid, v_rettype
  FROM pg_catalog.pg_proc AS p
  JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'rls_auto_enable'
    AND p.pronargs = 0;

  IF v_func_oid IS NULL THEN
    RAISE NOTICE 'Supabase-managed function public.rls_auto_enable() is not present in this environment; skipping EXECUTE revocation.';
    RETURN;
  END IF;

  IF v_rettype <> 'pg_catalog.event_trigger'::regtype THEN
    RAISE EXCEPTION
      'Unexpected return type (%) for public.rls_auto_enable(); expected event_trigger. Refusing to modify privileges.',
      v_rettype
      USING ERRCODE = '0A000';
  END IF;

  REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC;

  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM authenticated;
  END IF;

  RAISE NOTICE 'Revoked EXECUTE on event trigger function public.rls_auto_enable() from PUBLIC, anon, and authenticated.';
END;
$$;
