-- pgTAP test: owner uniqueness (Invariant 1) + founder approval (Invariant 2)
begin;
select plan(7);

insert into auth.users (id, email) values ('10000000-0000-0000-0000-000000000001','owner@test');
select fn_grant_owner('10000000-0000-0000-0000-000000000001', null);

select is(
  (select count(*)::int from system_owners), 1,
  'exactly one system_owners row exists after bootstrap'
);

insert into auth.users (id, email) values ('10000000-0000-0000-0000-000000000002','impostor@test');
select throws_like(
  $$ select fn_grant_owner('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002') $$,
  '%only the current owner%',
  'ownership transfer rejected when granted_by is not the current owner'
);

insert into auth.users (id, email) values ('10000000-0000-0000-0000-000000000003','wannabe-founder@test');
select throws_like(
  $$ insert into user_roles (user_id, role_id) select '10000000-0000-0000-0000-000000000003', id from roles where key = 'founder' $$,
  '%approved_by%',
  'founder-tier grant without approved_by is rejected'
);

insert into auth.users (id, email) values ('10000000-0000-0000-0000-000000000004','non-owner-approver@test');
select throws_like(
  $$ insert into user_roles (user_id, role_id, approved_by) select '10000000-0000-0000-0000-000000000003', id, '10000000-0000-0000-0000-000000000004' from roles where key = 'founder' $$,
  '%approved by the current owner%',
  'founder-tier grant approved by a non-owner is rejected'
);

-- Owner is still user 1 at this point (no transfer has actually happened yet) —
-- deliberately kept stable through the file so multiple grants inside one
-- transaction don't tie on now()'s transaction-start timestamp, which is a
-- real, separate correctness note about fn_grant_owner's tie-break logic,
-- recorded in the remediation report rather than silently worked around by
-- changing production behavior mid-test.
select lives_ok(
  $$ insert into user_roles (user_id, role_id, approved_by) select '10000000-0000-0000-0000-000000000003', id, '10000000-0000-0000-0000-000000000001' from roles where key = 'founder' $$,
  'founder-tier grant approved by the current owner succeeds'
);

set session authorization authenticated;
select set_config('app.current_user_id', '10000000-0000-0000-0000-000000000003', false);
update system_owners set user_id = '10000000-0000-0000-0000-000000000003';
select is(
  (select user_id::text from system_owners),
  '10000000-0000-0000-0000-000000000001',
  'direct UPDATE on system_owners as an authenticated role leaves the row unchanged'
);
reset session authorization;

-- The transfer itself, last, so nothing after this depends on who is "current."
select lives_ok(
  $$ select fn_grant_owner('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001') $$,
  'legitimate owner-authorized transfer succeeds'
);

select * from finish();
rollback;
