-- ============================================================================
-- Phase 10 (hardening) — CRITICAL: migration 0028 never actually revoked anything.
--
-- 0028 ran `revoke execute on function ... from anon, authenticated`. That removes only
-- grants made DIRECTLY to those two roles. Postgres grants EXECUTE on every new function
-- to the pseudo-role PUBLIC by default, and every role inherits PUBLIC — so `anon` and
-- `authenticated` kept EXECUTE through PUBLIC on all 31 functions 0028 listed, and on every
-- SECURITY DEFINER function added since (0029+). (`fn_emit_notification_event`, 0027, was
-- the one function revoked from PUBLIC correctly: its ACL is `{postgres=X/postgres}`; that
-- is why pgTAP 20 passed while nothing else was protected.)
--
-- Impact, demonstrated as the real `authenticated` role against a real Postgres, in a
-- rolled-back transaction: a user with NO roles and NO membership in the victim's
-- organization — who cannot even SELECT the payment under RLS — called
-- `fn_verify_payment(<victim payment>, <any uuid>)` through the same path PostgREST exposes
-- (/rest/v1/rpc/fn_verify_payment) and the payment became `verified` (Invariants 4 and 5:
-- verification is what unlocks development). The same user minted their own step-up
-- (reauthentication) token with `fn_issue_reauth_token` and no password (04 §6 defeated).
-- These functions deliberately trust their `p_actor_id`-style argument because the only
-- intended caller is the Next.js route that already authenticated the real user; the EXECUTE
-- grant was the only barrier, and it was open.
--
-- Fix (three parts):
--   1. Revoke EXECUTE from PUBLIC, anon AND authenticated on EVERY SECURITY DEFINER function
--      in `public` (excluding trigger functions, which cannot be called directly) except the
--      read-only predicates RLS policies evaluate AS THE CALLER. Done dynamically from
--      pg_proc, not from a hand-kept list — the hand-kept list is what went stale.
--   2. Grant EXECUTE to service_role explicitly (the admin client's role). Real Supabase
--      already grants it by default privilege; stating it here keeps this migration correct
--      on any Postgres where that default is absent.
--   3. Change the default so FUTURE functions created by the migration role are NOT
--      executable by PUBLIC/anon/authenticated. A new RLS predicate then needs an explicit
--      grant (loud, immediate "permission denied" in tests) instead of a new silently-open
--      mutation function (quiet, exploitable). pgTAP 23 enforces the invariant for all
--      current and future functions.
--
-- Read-only predicates that MUST stay callable by the querying role (verified by listing
-- every function referenced in pg_policy quals + every .rpc() call on a user-scoped client):
--   fn_has_permission, fn_is_team, fn_is_owner, fn_is_founder_or_owner, fn_is_org_member,
--   fn_is_project_accessible, fn_is_conversation_member, fn_is_conversation_participant,
--   fn_shares_conversation_with
-- Residual (documented, accepted): these accept a user-id argument, so a caller who already
-- knows a UUID can ask "is this user a founder/owner?". Disclosure of a boolean about an
-- already-known id; not an integrity risk. Removing the argument would change 9 policies.
-- ============================================================================

do $$
declare
  r record;
  keep_callable constant text[] := array[
    'fn_has_permission', 'fn_is_team', 'fn_is_owner', 'fn_is_founder_or_owner',
    'fn_is_org_member', 'fn_is_project_accessible', 'fn_is_conversation_member',
    'fn_is_conversation_participant', 'fn_shares_conversation_with'
  ];
begin
  for r in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prokind = 'f'
      and p.prosecdef
      and p.prorettype <> 'trigger'::regtype
      and p.proname <> all (keep_callable)
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
    execute format('grant execute on function %s to service_role', r.sig);
  end loop;
end
$$;

-- The read-only predicates: make the intended exposure explicit rather than accidental.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
      and p.proname in ('fn_has_permission', 'fn_is_team', 'fn_is_owner', 'fn_is_founder_or_owner',
        'fn_is_org_member', 'fn_is_project_accessible', 'fn_is_conversation_member',
        'fn_is_conversation_participant', 'fn_shares_conversation_with')
  loop
    execute format('revoke execute on function %s from public', r.sig);
    execute format('grant execute on function %s to anon, authenticated, service_role', r.sig);
  end loop;
end
$$;

-- Part 3: secure by default for everything the migration role creates from now on.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
