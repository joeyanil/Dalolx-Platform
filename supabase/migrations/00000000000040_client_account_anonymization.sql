-- ============================================================================
-- Phase 10 (hardening) — account deletion request (12_TESTING_ACCEPTANCE_SPEC.md §2.10;
-- 04_AUTH_SECURITY_SPEC.md §1: "Never a single 'delete everything' operation").
--
-- The platform had no account-deletion capability at all (no route, function or migration), so the
-- §2.10 scenario could not pass. This adds the DATABASE half: a function that anonymizes a CLIENT
-- account's personal profile data while deliberately leaving every financial, contractual,
-- dispute and audit record intact (11_AUDIT_BACKUP_RECOVERY_SPEC.md §4 retention classes).
--
-- What it changes   : profiles.{full_name, display_name, avatar_url, phone} → placeholder / NULL,
--                     profiles.anonymized_at set; the user's notification_preferences are deleted.
-- What it NEVER does: touch payments, invoices, quote/contract versions, disputes, refunds,
--                     audit_logs, security_events, organization_members, messages. Those rows keep
--                     pointing at the (now anonymous) user id, which is exactly the retained trail.
--                     (Message bodies and organization contact records are business records; whether
--                     any should also be redacted is a retention-policy decision for the founders —
--                     recorded in the Phase 10 findings, not decided here.)
-- Team accounts: refused. Spec: team/founder suspension or deletion is owner/founder-authorized only,
--                never self-service.
-- Idempotent: a second call on an already-anonymized account is a no-op, so the route can be retried
-- safely after a partial failure (e.g. the Auth ban succeeded but this step did not).
-- EXECUTE: service_role only (granted explicitly; see 0038 for why this must not be left to defaults).
-- ============================================================================

alter table profiles add column if not exists anonymized_at timestamptz;

create or replace function fn_anonymize_client_account(p_user_id uuid, p_actor_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from profiles where id = p_user_id) then
    raise exception 'profile % not found', p_user_id using errcode = 'P0002';
  end if;

  -- Team accounts (incl. founders and the owner) are never anonymized through this path.
  if fn_is_team(p_user_id) or fn_is_owner(p_user_id) then
    raise exception 'team accounts cannot be anonymized through the client deletion path' using errcode = '42501';
  end if;

  -- Idempotent retry.
  if (select anonymized_at from profiles where id = p_user_id) is not null then
    return;
  end if;

  update profiles
     set full_name = 'Deleted user',
         display_name = null,
         avatar_url = null,
         phone = null,
         anonymized_at = now(),
         updated_at = now()
   where id = p_user_id;

  delete from notification_preferences where user_id = p_user_id;

  insert into security_events (user_id, event_type, metadata)
  values (p_user_id, 'account_anonymized', jsonb_build_object('requested_by', p_actor_id));
end;
$$;

revoke execute on function fn_anonymize_client_account(uuid, uuid) from public, anon, authenticated;
grant execute on function fn_anonymize_client_account(uuid, uuid) to service_role;
