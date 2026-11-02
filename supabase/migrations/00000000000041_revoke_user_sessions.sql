-- ============================================================================
-- Phase 10 (hardening) — F-13: "force logout on suspension" was never actually happening.
--
-- POST /api/team/:userId/suspend called `admin.auth.admin.signOut(userId, "global")` and ignored the
-- result. In supabase-js v2 that method is `signOut(jwt, scope)`: it POSTs to /logout using the TARGET
-- USER'S ACCESS TOKEN as the bearer. The route passed a user id, GoTrue rejected it, the returned error
-- was discarded, and no session was revoked. (The ban_duration half worked: it blocks new logins and
-- token refreshes. The "kill every currently-active session immediately" half did nothing.)
-- 04_AUTH_SECURITY_SPEC.md §7 and 12_TESTING_ACCEPTANCE_SPEC.md §2.9 require it.
--
-- The auth library offers no revoke-by-user-id call, so this does it where the data lives: delete the
-- user's rows from auth.sessions (GoTrue then rejects any access token carrying that session_id and can
-- no longer refresh) and their refresh tokens. SECURITY DEFINER, EXECUTE service_role only (see 0038).
--
-- Known residual (documented, not solvable here): PostgREST validates a JWT's signature and expiry only,
-- so an access token issued before revocation still passes RLS-gated direct database calls until it
-- expires (Supabase default 1h). Every Next.js route re-validates through GoTrue and is cut off at once.
-- Mitigation lives in project Auth settings (shorter JWT expiry) — see the Phase 10 findings.
-- ============================================================================

create or replace function fn_revoke_user_sessions(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_sessions integer;
begin
  delete from auth.refresh_tokens where user_id = p_user_id::text;
  with d as (delete from auth.sessions where user_id = p_user_id returning 1)
  select count(*) into v_sessions from d;
  return v_sessions;
end;
$$;

revoke execute on function fn_revoke_user_sessions(uuid) from public, anon, authenticated;
grant execute on function fn_revoke_user_sessions(uuid) to service_role;
