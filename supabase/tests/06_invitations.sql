-- pgTAP test: team invitations (04_AUTH_SECURITY_SPEC.md §2), Phase 2.
begin;
select plan(10);

insert into auth.users (id, email) values
  ('70000000-0000-0000-0000-000000000001','owner@test'),
  ('70000000-0000-0000-0000-000000000002','engineer@test'),
  ('70000000-0000-0000-0000-000000000003','invitee@test'),
  ('70000000-0000-0000-0000-000000000004','invitee2@test');
select fn_grant_owner('70000000-0000-0000-0000-000000000001', null);
insert into user_roles (user_id, role_id, approved_by)
  select '70000000-0000-0000-0000-000000000002', id, '70000000-0000-0000-0000-000000000001' from roles where key = 'engineer';

-- A non-founder/owner cannot send an invitation
select throws_like(
  $$ select fn_create_invitation('new@test.com', 'engineer', '70000000-0000-0000-0000-000000000003') $$,
  '%founder or owner%',
  'a non-founder/owner cannot create an invitation'
);

-- An engineer (team, but not founder/owner) cannot invite either
select throws_like(
  $$ select fn_create_invitation('new@test.com', 'engineer', '70000000-0000-0000-0000-000000000002') $$,
  '%founder or owner%',
  'an engineer (non-founder-tier) cannot create an invitation'
);

-- The owner CAN invite a non-founder role
select lives_ok(
  $$ select fn_create_invitation('newdesigner@test.com', 'designer', '70000000-0000-0000-0000-000000000001') $$,
  'the owner can invite a non-founder role'
);

-- A non-owner cannot invite a FOUNDER-tier role, even if they are themselves a founder
insert into user_roles (user_id, role_id, approved_by)
  select '70000000-0000-0000-0000-000000000002', id, '70000000-0000-0000-0000-000000000001' from roles where key = 'founder';
select throws_like(
  $$ select fn_create_invitation('newfounder@test.com', 'founder', '70000000-0000-0000-0000-000000000002') $$,
  '%owner may invite a founder%',
  'a founder (non-owner) cannot invite another founder-tier member'
);

-- The owner CAN invite a founder-tier role
select lives_ok(
  $$ select fn_create_invitation('newfounder2@test.com', 'founder', '70000000-0000-0000-0000-000000000001') $$,
  'the owner can invite a founder-tier member'
);

-- Acceptance: unknown token rejected
select throws_like(
  $$ select fn_accept_invitation('00000000-0000-0000-0000-000000000000', '70000000-0000-0000-0000-000000000003') $$,
  '%not found%',
  'accepting an unknown token is rejected'
);

-- Acceptance: real flow, end to end
select fn_create_invitation('realinvitee@test.com', 'engineer', '70000000-0000-0000-0000-000000000001');
select lives_ok(
  format(
    $$ select fn_accept_invitation('%s'::uuid, '70000000-0000-0000-0000-000000000003') $$,
    (select token from invitations where email = 'realinvitee@test.com')
  ),
  'accepting a real, unexpired, unused invitation succeeds'
);
select is(
  (select r.key from user_roles ur join roles r on r.id = ur.role_id
   where ur.user_id = '70000000-0000-0000-0000-000000000003'),
  'engineer',
  'the accepting user now has the pre-selected role, not a self-chosen one'
);

-- Single-use: accepting the same token again is rejected
select throws_like(
  format(
    $$ select fn_accept_invitation('%s'::uuid, '70000000-0000-0000-0000-000000000004') $$,
    (select token from invitations where email = 'realinvitee@test.com')
  ),
  '%already accepted%',
  'a single-use invitation cannot be accepted twice, even by a different user'
);

-- Expiry: an expired invitation is rejected
select fn_create_invitation('expired@test.com', 'engineer', '70000000-0000-0000-0000-000000000001');
update invitations set expires_at = now() - interval '1 day' where email = 'expired@test.com';
select throws_like(
  format(
    $$ select fn_accept_invitation('%s'::uuid, '70000000-0000-0000-0000-000000000004') $$,
    (select token from invitations where email = 'expired@test.com')
  ),
  '%expired%',
  'an expired invitation is rejected'
);

select * from finish();
rollback;
