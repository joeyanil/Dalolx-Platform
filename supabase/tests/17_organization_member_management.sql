-- pgTAP test: organization_members.org_role UPDATE policy + the
-- organization_invitations functions, both added by migration 0031 to
-- close the empty-stub GET/POST /api/organizations/:id/members* routes
-- (03_API_CONTRACTS.md §2). Run as the REAL `authenticated` role for the
-- RLS-dependent assertions (T1-T4), same discipline as 16 — a superuser
-- session would pass regardless of whether the policy is correct.
-- Also directly exercises Invariant 3 (tenant isolation) for the
-- organizations table itself and for the new cross-org role-update case,
-- which 02_tenant_isolation.sql didn't cover (it only exercised `projects`).
begin;
select plan(10);

insert into auth.users (id, email) values
  ('91000000-0000-0000-0000-000000000001', 'orgA-admin@test'),
  ('91000000-0000-0000-0000-000000000002', 'orgA-contact@test'),
  ('91000000-0000-0000-0000-000000000003', 'orgB-admin@test'),
  ('91000000-0000-0000-0000-000000000004', 'team-founder@test'),
  ('91000000-0000-0000-0000-000000000005', 'newhire-accepting@test');

insert into organizations (id, name, kind) values
  ('91000000-0000-0000-0000-0000000000a1', 'Org A', 'client'),
  ('91000000-0000-0000-0000-0000000000b1', 'Org B', 'client');

insert into organization_members (organization_id, user_id, org_role) values
  ('91000000-0000-0000-0000-0000000000a1', '91000000-0000-0000-0000-000000000001', 'org_admin'),
  ('91000000-0000-0000-0000-0000000000a1', '91000000-0000-0000-0000-000000000002', 'project_contact'),
  ('91000000-0000-0000-0000-0000000000b1', '91000000-0000-0000-0000-000000000003', 'org_admin');

-- 'engineer' (non-founder-tier) is enough to make fn_is_team() true without
-- tripping trg_founder_approval_required (Invariant 2), which only this
-- file doesn't need to exercise.
insert into user_roles (user_id, role_id)
  select '91000000-0000-0000-0000-000000000004', id from roles where key = 'engineer';

-- ============================================================================
-- organizations_read — Invariant 3, the direct dependency of the new
-- GET /api/organizations/:id route.
-- ============================================================================
set role authenticated;
set local app.current_user_id = '91000000-0000-0000-0000-000000000001';
select is(
  (select name from organizations where id = '91000000-0000-0000-0000-0000000000b1'),
  null,
  'Org A member cannot read Org B''s organization row by id'
);
select is(
  (select name from organizations where id = '91000000-0000-0000-0000-0000000000a1'),
  'Org A',
  'Org A member can read their own organization row'
);
reset role;

-- ============================================================================
-- organization_members_role_update (T1-T4)
-- ============================================================================
-- T1: Org A's org_admin can change a fellow Org A member's role.
set role authenticated;
set local app.current_user_id = '91000000-0000-0000-0000-000000000001';
update organization_members set org_role = 'billing_contact'
  where organization_id = '91000000-0000-0000-0000-0000000000a1'
    and user_id = '91000000-0000-0000-0000-000000000002';
reset role;
select is(
  (select org_role from organization_members where user_id = '91000000-0000-0000-0000-000000000002'),
  'billing_contact',
  'an org_admin can change a fellow member''s org_role within the same org'
);

-- T2: a non-org_admin member (now billing_contact) cannot change anyone's role.
set role authenticated;
set local app.current_user_id = '91000000-0000-0000-0000-000000000002';
update organization_members set org_role = 'org_admin'
  where organization_id = '91000000-0000-0000-0000-0000000000a1'
    and user_id = '91000000-0000-0000-0000-000000000002';
reset role;
select is(
  (select org_role from organization_members where user_id = '91000000-0000-0000-0000-000000000002'),
  'billing_contact',
  'a non-org_admin member cannot change org_role, not even their own'
);

-- T3: Org A's org_admin cannot reach into Org B to change a role there
-- (Invariant 3, applied to the new UPDATE path specifically).
set role authenticated;
set local app.current_user_id = '91000000-0000-0000-0000-000000000001';
update organization_members set org_role = 'billing_contact'
  where organization_id = '91000000-0000-0000-0000-0000000000b1'
    and user_id = '91000000-0000-0000-0000-000000000003';
reset role;
select is(
  (select org_role from organization_members where user_id = '91000000-0000-0000-0000-000000000003'),
  'org_admin',
  'an org_admin of Org A cannot change a member''s role in Org B'
);

-- T4: a team member (founder) can change org_role in any organization.
set role authenticated;
set local app.current_user_id = '91000000-0000-0000-0000-000000000004';
update organization_members set org_role = 'technical_contact'
  where organization_id = '91000000-0000-0000-0000-0000000000b1'
    and user_id = '91000000-0000-0000-0000-000000000003';
reset role;
select is(
  (select org_role from organization_members where user_id = '91000000-0000-0000-0000-000000000003'),
  'technical_contact',
  'a team member can change org_role in any organization'
);

-- ============================================================================
-- fn_create_organization_invitation / fn_accept_organization_invitation
-- ============================================================================
-- T5: an org_admin of the target org may create an invitation.
select lives_ok(
  $$ select fn_create_organization_invitation(
       '91000000-0000-0000-0000-0000000000a1', 'newhire@test', 'project_contact',
       '91000000-0000-0000-0000-000000000001') $$,
  'org_admin of the target org can create an invitation'
);

-- T6: a non-admin, non-team caller is rejected.
select throws_ok(
  $$ select fn_create_organization_invitation(
       '91000000-0000-0000-0000-0000000000a1', 'someone@test', 'project_contact',
       '91000000-0000-0000-0000-000000000002') $$,
  '42501',
  'only an org_admin of this organization, or a team member, may invite a co-worker'
);

-- T7: accepting inserts organization_members with the invited org_role.
select fn_accept_organization_invitation(
  (select token from organization_invitations where email = 'newhire@test'),
  '91000000-0000-0000-0000-000000000005'
);
select is(
  (select org_role from organization_members
     where organization_id = '91000000-0000-0000-0000-0000000000a1'
       and user_id = '91000000-0000-0000-0000-000000000005'),
  'project_contact',
  'accepting an invitation adds the member with the invited org_role'
);

-- T8: the same token cannot be accepted twice.
select throws_ok(
  $$ select fn_accept_organization_invitation(
       (select token from organization_invitations where email = 'newhire@test'),
       '91000000-0000-0000-0000-000000000006') $$,
  '23514',
  'invitation already accepted'
);

select * from finish();
rollback;
