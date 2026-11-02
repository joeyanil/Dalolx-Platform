-- Phase 2. 04_AUTH_SECURITY_SPEC.md §2 (verbatim flow):
-- "authorized founder/owner sends invite with a pre-selected role -> invitee
-- cannot choose their own role -> single-use, expiring (~7 days) link -> on
-- acceptance, user_roles row created with invited_by recorded -> founder-tier
-- roles additionally require approved_by = owner, checked server-side."
--
-- No `invitations` table exists anywhere in 02_DATABASE_SPEC.md's own
-- inventory — referenced by six other documents but never actually
-- schema'd. Added here, now that Phase 2 needs it, rather than earlier.

create table invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  role_id uuid not null references roles(id) on delete restrict,
  invited_by uuid not null references auth.users(id),
  token uuid not null unique default gen_random_uuid(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

alter table invitations enable row level security;
alter table invitations force row level security;

create policy invitations_read on invitations for select using (fn_is_founder_or_owner());
-- No direct INSERT/UPDATE policy for any interactive role — creation and
-- acceptance both go through the functions below, matching the same
-- pattern established for every other function-gated mutation in this
-- schema (Blocker 1's lesson applied from the start here, not retrofitted).
revoke insert, update, delete on invitations from authenticated, anon;

-- ============================================================================
-- fn_create_invitation — the only path to a new invitation.
-- ============================================================================
create or replace function fn_create_invitation(
  p_email text,
  p_role_key text,
  p_invited_by uuid
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role_id uuid;
  v_invitation_id uuid;
  v_current_owner uuid;
begin
  if not fn_is_founder_or_owner(p_invited_by) then
    raise exception 'only a founder or owner may send an invitation' using errcode = '42501';
  end if;

  select id into v_role_id from roles where key = p_role_key;
  if v_role_id is null then
    raise exception 'unknown role key %', p_role_key using errcode = '22023';
  end if;

  -- Front-load the founder-approval check at invite time (not just at
  -- accept time) so a non-owner never sends an invitation that is
  -- predictably going to fail later — real defense still lives in
  -- trg_founder_approval_required at acceptance (migration 0012), this is
  -- the "fail fast, fail clearly" layer on top.
  if p_role_key = 'founder' then
    select user_id into v_current_owner from system_owners order by granted_at desc limit 1;
    if p_invited_by is distinct from v_current_owner then
      raise exception 'only the owner may invite a founder-tier member' using errcode = '42501';
    end if;
  end if;

  insert into invitations (email, role_id, invited_by)
  values (lower(trim(p_email)), v_role_id, p_invited_by)
  returning id into v_invitation_id;

  return v_invitation_id;
end;
$$;

-- ============================================================================
-- fn_accept_invitation — the only path to accepting one. Single-use,
-- expiring, and the founder-approval trigger fires naturally through the
-- normal user_roles insert path (no special-casing needed here).
-- ============================================================================
create or replace function fn_accept_invitation(
  p_token uuid,
  p_accepting_user_id uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invitation invitations%rowtype;
begin
  select * into v_invitation from invitations where token = p_token for update;

  if v_invitation.id is null then
    raise exception 'invitation not found' using errcode = 'P0002';
  end if;
  if v_invitation.accepted_at is not null then
    raise exception 'invitation already accepted' using errcode = '23514';
  end if;
  if v_invitation.expires_at < now() then
    raise exception 'invitation expired' using errcode = '23514';
  end if;

  -- invited_by becomes approved_by on the resulting user_roles row — for a
  -- founder-tier invite, fn_create_invitation already required invited_by
  -- to be the owner, so trg_founder_approval_required (migration 0012)
  -- passes naturally rather than needing a duplicate check here.
  insert into user_roles (user_id, role_id, invited_by, approved_by)
  values (p_accepting_user_id, v_invitation.role_id, v_invitation.invited_by, v_invitation.invited_by);

  update invitations
    set accepted_at = now(), accepted_by = p_accepting_user_id
    where id = v_invitation.id;
end;
$$;
