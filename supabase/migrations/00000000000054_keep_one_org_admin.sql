-- ============================================================================
-- Phase 12 — an organization must always keep at least one org_admin.
--
-- Found while building the member-management screen: the role-change policy (0031) lets an org_admin update any member of their own
-- organization, INCLUDING themselves, and nothing stopped the only org_admin from demoting themselves. The client organization was
-- then left with nobody able to invite co-workers or change roles — recoverable only by the Dalolx team, and invisible to the client.
--
-- Guard: a BEFORE UPDATE OF org_role trigger refuses a change that takes the organization's LAST org_admin to another role.
-- Deliberately UPDATE-only: DELETE is untouched, because client account deletion/anonymisation (0040) legitimately removes
-- memberships, and an account-deletion request must never be blocked by this rule.
-- An organization that already has no org_admin (legacy data) is not blocked from getting one, nor from other changes.
-- Dalolx team members are exempt: they are who repairs an organization (e.g. its only admin left the company), and test 17 pins that a
-- team member may change any organization's roles. The rule exists to stop a CLIENT locking their own organization out.
-- ============================================================================
create or replace function fn_guard_last_org_admin()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if fn_is_team() then return new; end if;
  if old.org_role = 'org_admin' and new.org_role <> 'org_admin' then
    if not exists (
      select 1 from organization_members m
       where m.organization_id = old.organization_id and m.org_role = 'org_admin' and m.user_id <> old.user_id
    ) then
      raise exception 'an organization must keep at least one org_admin' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_last_org_admin on organization_members;
create trigger trg_guard_last_org_admin
  before update of org_role on organization_members
  for each row execute function fn_guard_last_org_admin();

revoke all on function fn_guard_last_org_admin() from public, anon, authenticated;
