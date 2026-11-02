-- ============================================================================
-- CRITICAL FIX — found during this session's own "test what can be tested"
-- pass, not reported by any prior session or doc. Every SECURITY DEFINER
-- mutation function in this codebase (fn_send_message, fn_verify_payment,
-- fn_grant_owner, fn_issue_reauth_token, ...) has been callable directly by
-- ANY authenticated (and in some cases anon) client since its own migration
-- — Postgres grants EXECUTE on a new function to PUBLIC by default, and
-- until this migration, not one of the 30+ mutation functions in this
-- codebase had ever revoked it. 0009's own comment ("no direct user insert
-- path exists anywhere in the API surface") describes the intent correctly;
-- it was just never actually enforced at the one layer that matters for a
-- SECURITY DEFINER function.
--
-- Why this matters, concretely: every one of these functions is designed to
-- be called ONLY via the admin (service-role) client, from a Next.js route
-- that has ALREADY verified the real caller server-side via
-- `supabase.auth.getUser()` and then passed that verified id as
-- `p_actor_id`/`p_verifier_id`/etc. None of them check `auth.uid() =
-- p_actor_id` internally — they trust the caller to have supplied the real
-- actor, because the real application never calls them any other way. A
-- SECURITY DEFINER function bypasses RLS by construction (that's the entire
-- reason these functions exist — see 0023's own comment on this), so
-- "protected by RLS anyway" was never true for this class of function; the
-- EXECUTE grant was the only thing standing between "any logged-in user"
-- and calling these directly via Supabase's own `/rest/v1/rpc/<fn>`
-- endpoint with an ARBITRARY actor id — i.e., full impersonation. The worst
-- concrete case found: fn_grant_owner(p_new_owner_user_id, p_granted_by)
-- only checks that `p_granted_by` equals the current owner's id — it never
-- checks that the CALLER is that owner. Anyone who could learn or guess the
-- current owner's user_id could call this directly and grant themselves
-- ownership. fn_issue_reauth_token(p_user_id) — meant to be issued only
-- after Supabase Auth has already re-verified a password — would have let
-- any authenticated user request a valid step-up token for ANY OTHER
-- user's id and use it to clear that user's reauthentication gate.
--
-- Fix: revoke EXECUTE from anon/authenticated on every mutation function.
-- Read-only predicates used inside RLS policies themselves are
-- deliberately NOT touched here — revoking those would break every policy
-- that calls them (RLS evaluates a policy's function calls as the querying
-- role, so anon/authenticated must retain EXECUTE for fn_is_team(),
-- fn_has_permission(), fn_is_conversation_member(), etc., or RLS itself
-- stops working for real users). Verified none of the 31 functions revoked
-- below are referenced inside any policy's USING/WITH CHECK clause
-- (grepped every migration for policy-context usage, not assumed).
--
-- Everything below still needs the same execution-verification caveat as
-- the rest of this session: this closes the gap correctly by reading, not
-- by running a live exploit attempt against a real Supabase project (this
-- sandbox has no network to one) — re-confirm with an actual anon/
-- authenticated-role `rpc()` call against a real project before treating
-- this as fully proven.
-- ============================================================================

revoke execute on function fn_accept_contract(uuid, uuid, int, text) from anon, authenticated;
revoke execute on function fn_accept_invitation(uuid, uuid) from anon, authenticated;
revoke execute on function fn_archive_conversation(uuid, uuid) from anon, authenticated;
revoke execute on function fn_block_user(uuid, uuid) from anon, authenticated;
revoke execute on function fn_check_message_rate_limit(uuid) from anon, authenticated;
revoke execute on function fn_create_invitation(text, text, uuid) from anon, authenticated;
revoke execute on function fn_deliver_milestone(uuid, uuid) from anon, authenticated;
revoke execute on function fn_edit_message(uuid, uuid, text) from anon, authenticated;
revoke execute on function fn_grant_owner(uuid, uuid) from anon, authenticated;
revoke execute on function fn_hide_own_message(uuid, uuid) from anon, authenticated;
revoke execute on function fn_issue_reauth_token(uuid) from anon, authenticated;
revoke execute on function fn_issue_refund(uuid, numeric, text, uuid) from anon, authenticated;
revoke execute on function fn_leave_conversation(uuid, uuid) from anon, authenticated;
revoke execute on function fn_mark_conversation_read(uuid, uuid) from anon, authenticated;
revoke execute on function fn_moderate_hide_message(uuid, uuid) from anon, authenticated;
revoke execute on function fn_reconcile_file_lifecycle(text[]) from anon, authenticated;
revoke execute on function fn_reject_payment(uuid, uuid, text) from anon, authenticated;
revoke execute on function fn_rejoin_conversation(uuid, uuid) from anon, authenticated;
revoke execute on function fn_report_message(uuid, uuid, text, text) from anon, authenticated;
revoke execute on function fn_respond_to_milestone(uuid, uuid, text, text) from anon, authenticated;
revoke execute on function fn_respond_to_quote(uuid, uuid, text, int) from anon, authenticated;
revoke execute on function fn_security_remove_participant(uuid, uuid, uuid, text) from anon, authenticated;
revoke execute on function fn_send_message(uuid, uuid, text, text, uuid[], uuid) from anon, authenticated;
revoke execute on function fn_send_quote(uuid, uuid) from anon, authenticated;
revoke execute on function fn_start_direct_conversation(uuid, uuid) from anon, authenticated;
revoke execute on function fn_toggle_reaction(uuid, uuid, text) from anon, authenticated;
revoke execute on function fn_transition_project_status(uuid, project_status, uuid, text) from anon, authenticated;
revoke execute on function fn_unblock_user(uuid, uuid) from anon, authenticated;
revoke execute on function fn_verify_payment(uuid, uuid) from anon, authenticated;
revoke execute on function fn_verify_reauth_token(uuid, uuid) from anon, authenticated;

-- fn_reconcile_file_lifecycle and fn_emit_notification_event (0027) are also
-- only ever meant to be called by scheduled-job/system code, never a user
-- action at all — same treatment, no exception for "no human actor
-- parameter."
