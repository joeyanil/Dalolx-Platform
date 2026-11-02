-- Phase 3 (Core API). 03_API_CONTRACTS.md §2 names three organization/member
-- endpoints (GET /api/organizations/:id, POST .../members,
-- POST .../members/:memberId/role) whose directories existed but had no
-- route.ts at all — the exact empty-stub-directory shape the
-- system-owners/transfer gap had in Phase 2. GET /api/organizations/:id and
-- GET /api/projects/:id need no new DB work (RLS already scopes both reads
-- correctly); this migration adds what the two mutating endpoints actually
-- need that didn't exist yet.

-- ============================================================================
-- organization_members.org_role — currently has NO update path at all.
-- 0013 added an INSERT policy (an org_admin may add a co-worker) but never
-- an UPDATE one, and force-RLS with no matching policy means the column is
-- unreachable — not merely RLS-scoped — from every interactive role today.
-- "changes a member's org role" (03 §2, POST .../members/:memberId/role)
-- needs one. Mirrors the column-lockdown recipe 0015 already established for
-- this exact bypass shape (broad UPDATE grant + a policy is not equivalent
-- to a narrow one — see 0015's own comment): revoke the implicit
-- alter-default-privileges table-wide grant first, then re-grant only the
-- one column this feature needs, before adding the policy — so a future
-- broad `organization_members` UPDATE policy can never silently reopen
-- organization_id/user_id to direct client writes via this same path.
-- ============================================================================
revoke update on organization_members from authenticated;
grant update (org_role) on organization_members to authenticated;

create policy organization_members_role_update on organization_members for update
  using (
    fn_is_team() or
    exists (select 1 from organization_members m where m.organization_id = organization_members.organization_id
            and m.user_id = auth.uid() and m.org_role = 'org_admin')
  )
  with check (
    fn_is_team() or
    exists (select 1 from organization_members m where m.organization_id = organization_members.organization_id
            and m.user_id = auth.uid() and m.org_role = 'org_admin')
  );

-- ============================================================================
-- organization_invitations — "invites a co-worker into the same client org"
-- (03 §2, POST /api/organizations/:id/members) has no mechanism anywhere in
-- the schema. `invitations` (0018) is explicitly team-RBAC-only — keyed to
-- `roles`/`role_id`, gated by fn_is_founder_or_owner, built for
-- 04_AUTH_SECURITY_SPEC.md §2's "team members are never self-registered"
-- flow — the wrong shape for a client org_role invite (no such `roles` row
-- exists for a client co-worker, and an org_admin is neither a founder nor
-- the owner). This is a genuine gap no doc resolves beyond that one
-- contract-table row, so it's built following the already-reviewed shape of
-- 0018 almost exactly (single-use token, 7-day expiry, function-gated
-- create+accept, no direct INSERT/UPDATE policy for any interactive role) —
-- org_admin-of-that-org substitutes for founder-or-owner as the authorizing
-- check, and org_role substitutes for role_id.
--
-- Deliberately NOT built here: an actual email send. 0018's own team
-- invitation flow doesn't send one either —
-- src/server/notifications/email/sender.ts exists but has zero callers
-- anywhere in this app, for any flow, today. Wiring that up is Phase 7
-- (Notifications)'s fan-out territory per the phase-gate boundary rule, not
-- something to fix incidentally while closing a Phase-3-owned route gap.
-- ============================================================================
create table organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  email text not null,
  org_role text not null check (org_role in ('org_admin', 'project_contact', 'billing_contact', 'technical_contact')),
  invited_by uuid not null references auth.users(id),
  token uuid not null unique default gen_random_uuid(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

alter table organization_invitations enable row level security;
alter table organization_invitations force row level security;

create policy organization_invitations_read on organization_invitations for select
  using (fn_is_org_member(organization_id) or fn_is_team());
-- Same reasoning as 0018: creation and acceptance both go through the
-- functions below; no interactive role gets a direct write path.
revoke insert, update, delete on organization_invitations from authenticated, anon;

create or replace function fn_create_organization_invitation(
  p_organization_id uuid,
  p_email text,
  p_org_role text,
  p_invited_by uuid
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invitation_id uuid;
begin
  if p_org_role not in ('org_admin', 'project_contact', 'billing_contact', 'technical_contact') then
    raise exception 'unknown org_role %', p_org_role using errcode = '22023';
  end if;

  if not (
    fn_is_team(p_invited_by) or
    exists (select 1 from organization_members m where m.organization_id = p_organization_id
            and m.user_id = p_invited_by and m.org_role = 'org_admin')
  ) then
    raise exception 'only an org_admin of this organization, or a team member, may invite a co-worker' using errcode = '42501';
  end if;

  insert into organization_invitations (organization_id, email, org_role, invited_by)
  values (p_organization_id, lower(trim(p_email)), p_org_role, p_invited_by)
  returning id into v_invitation_id;

  return v_invitation_id;
end;
$$;

-- Idempotent-by-membership on accept (on conflict do update, not error):
-- someone already added directly by an org_admin before their own invite
-- link is clicked should not hit a hard failure — the invite is honored as
-- a (possible) role update instead of silently orphaned.
create or replace function fn_accept_organization_invitation(
  p_token uuid,
  p_accepting_user_id uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invitation organization_invitations%rowtype;
begin
  select * into v_invitation from organization_invitations where token = p_token for update;

  if v_invitation.id is null then
    raise exception 'invitation not found' using errcode = 'P0002';
  end if;
  if v_invitation.accepted_at is not null then
    raise exception 'invitation already accepted' using errcode = '23514';
  end if;
  if v_invitation.expires_at < now() then
    raise exception 'invitation expired' using errcode = '23514';
  end if;

  insert into organization_members (organization_id, user_id, org_role)
  values (v_invitation.organization_id, p_accepting_user_id, v_invitation.org_role)
  on conflict (organization_id, user_id) do update set org_role = excluded.org_role;

  update organization_invitations
    set accepted_at = now(), accepted_by = p_accepting_user_id
    where id = v_invitation.id;
end;
$$;

-- 0028's lesson applied from the start, not retrofitted: every SECURITY
-- DEFINER mutation function must have EXECUTE revoked from anon/authenticated
-- the moment it's created, or it's directly callable via PostgREST rpc()
-- with an arbitrary actor id the instant this migration lands.
revoke execute on function fn_create_organization_invitation(uuid, text, text, uuid) from anon, authenticated;
revoke execute on function fn_accept_organization_invitation(uuid, uuid) from anon, authenticated;
