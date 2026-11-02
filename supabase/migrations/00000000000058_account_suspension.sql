-- ============================================================================
-- Phase 13 / Phase 4 — suspend and reinstate accounts (clients and team).
--
-- Until now suspension existed only for the team, only as a Supabase Auth ban, with no record in our own tables and no way back.
-- This migration adds the record and the rules; the Auth ban itself (and the session revocation) stays in the API route, because
-- only the Auth admin API can set it. The profile flag is what the screens read and what makes "already suspended" detectable.
--
--   profiles.suspended_at / suspended_by / suspension_reason   (authenticated users cannot write them: 0053 column grants)
--   fn_check_account_action(actor, target, kind, action)       read-only: raises when the action is not allowed (routes call it BEFORE banning)
--   fn_suspend_account / fn_reinstate_account                  re-check under a row lock, then set / clear the flag
--
-- Rules (all enforced here, not only in the route):
--   * only a founder or the owner acts; nobody acts on themselves; the owner can never be suspended;
--   * a founder can be suspended or reinstated only by the owner;
--   * kind 'client' = a non-team account, kind 'team' = a team account (so the client screen can never reach a team member);
--   * a deleted (anonymized) account can never be reinstated;
--   * suspending an already-suspended account, or reinstating one that is not suspended, is a state conflict.
-- Suspension has NO effect on projects, payments or files (owner decision). Money is never touched (Invariant 14).
-- ============================================================================

alter table profiles add column suspended_at timestamptz;
alter table profiles add column suspended_by uuid references auth.users(id) on delete set null;
alter table profiles add column suspension_reason text check (suspension_reason is null or char_length(suspension_reason) <= 500);

-- Accounts the team suspended before this migration existed (Auth ban of ~10 years, not a deleted account) get the flag too,
-- so they can be reinstated and show correctly. Written with to_jsonb so it also runs where auth.users has no banned_until column.
update profiles p
   set suspended_at = now(), suspension_reason = 'suspended before reinstatement was available'
  from auth.users u
 where u.id = p.id
   and p.anonymized_at is null
   and p.suspended_at is null
   and nullif(to_jsonb(u) ->> 'banned_until', '') is not null
   and (to_jsonb(u) ->> 'banned_until')::timestamptz > now() + interval '1 year';

create or replace function fn_check_account_action(p_actor uuid, p_target uuid, p_kind text, p_action text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_suspended timestamptz;
  v_anonymized timestamptz;
  v_found boolean;
begin
  if p_kind is null or p_kind not in ('client', 'team') or p_action is null or p_action not in ('suspend', 'reinstate') then
    raise exception 'invalid account action' using errcode = '22023';
  end if;
  if not fn_is_founder_or_owner(p_actor) then
    raise exception 'only a founder or the owner may suspend or reinstate accounts' using errcode = '42501';
  end if;
  if p_target = p_actor then
    raise exception 'you cannot suspend or reinstate your own account' using errcode = '22023';
  end if;
  if fn_is_owner(p_target) then
    raise exception 'the owner account cannot be suspended' using errcode = '42501';
  end if;
  if fn_is_founder_or_owner(p_target) and not fn_is_owner(p_actor) then
    raise exception 'only the owner may act on a founder account' using errcode = '42501';
  end if;

  select true, suspended_at, anonymized_at into v_found, v_suspended, v_anonymized from profiles where id = p_target;
  if v_found is null then
    raise exception 'account not found' using errcode = 'P0002';
  end if;
  if p_kind = 'client' and fn_is_team(p_target) then
    raise exception 'this is a team account, not a client account' using errcode = '22023';
  end if;
  if p_kind = 'team' and not fn_is_team(p_target) then
    raise exception 'this is a client account, not a team account' using errcode = '22023';
  end if;
  if v_anonymized is not null then
    raise exception 'this account was deleted' using errcode = '55000';
  end if;
  if p_action = 'suspend' and v_suspended is not null then
    raise exception 'this account is already suspended' using errcode = '55000';
  end if;
  if p_action = 'reinstate' and v_suspended is null then
    raise exception 'this account is not suspended' using errcode = '55000';
  end if;
end;
$$;

create or replace function fn_suspend_account(p_actor uuid, p_target uuid, p_kind text, p_reason text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'the reason must be at most 500 characters' using errcode = '22023';
  end if;
  perform 1 from profiles where id = p_target for update;      -- serialise two people suspending at once
  perform fn_check_account_action(p_actor, p_target, p_kind, 'suspend');
  update profiles set suspended_at = now(), suspended_by = p_actor, suspension_reason = v_reason where id = p_target;
end;
$$;

create or replace function fn_reinstate_account(p_actor uuid, p_target uuid, p_kind text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform 1 from profiles where id = p_target for update;
  perform fn_check_account_action(p_actor, p_target, p_kind, 'reinstate');
  update profiles set suspended_at = null, suspended_by = null, suspension_reason = null where id = p_target;
end;
$$;

revoke execute on function fn_check_account_action(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function fn_suspend_account(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function fn_reinstate_account(uuid, uuid, text) from public, anon, authenticated;
grant execute on function fn_check_account_action(uuid, uuid, text, text) to service_role;
grant execute on function fn_suspend_account(uuid, uuid, text, text) to service_role;
grant execute on function fn_reinstate_account(uuid, uuid, text) to service_role;
