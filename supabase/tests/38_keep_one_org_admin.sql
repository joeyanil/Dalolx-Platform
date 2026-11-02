-- pgTAP: an organization always keeps at least one org_admin (Phase 12, migration 0054).
begin;
select plan(10);

insert into auth.users (id, email) values
  ('38000000-0000-0000-0000-000000000001','a@x'), ('38000000-0000-0000-0000-000000000002','b@x'), ('38000000-0000-0000-0000-000000000003','c@x');
insert into organizations (id, name, kind) values ('38000000-0000-0000-0000-0000000000a1','Solo','client'), ('38000000-0000-0000-0000-0000000000a2','Pair','client'), ('38000000-0000-0000-0000-0000000000a3','Legacy no admin','client');
insert into organization_members (organization_id, user_id, org_role) values
  ('38000000-0000-0000-0000-0000000000a1','38000000-0000-0000-0000-000000000001','org_admin'),
  ('38000000-0000-0000-0000-0000000000a2','38000000-0000-0000-0000-000000000001','org_admin'),
  ('38000000-0000-0000-0000-0000000000a2','38000000-0000-0000-0000-000000000002','org_admin'),
  ('38000000-0000-0000-0000-0000000000a3','38000000-0000-0000-0000-000000000003','project_contact');

select throws_ok($$ update organization_members set org_role = 'project_contact' where organization_id = '38000000-0000-0000-0000-0000000000a1' and user_id = '38000000-0000-0000-0000-000000000001' $$,
  '23514', 'an organization must keep at least one org_admin', 'the ONLY org_admin cannot be demoted (even by a superuser-path update)');
select is((select org_role from organization_members where organization_id = '38000000-0000-0000-0000-0000000000a1'), 'org_admin', '...and the row is unchanged');

select lives_ok($$ update organization_members set org_role = 'billing_contact' where organization_id = '38000000-0000-0000-0000-0000000000a2' and user_id = '38000000-0000-0000-0000-000000000002' $$, 'with a second org_admin, one may be demoted');
select throws_ok($$ update organization_members set org_role = 'technical_contact' where organization_id = '38000000-0000-0000-0000-0000000000a2' and user_id = '38000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'but then the remaining one is the last, and is protected');

select lives_ok($$ update organization_members set org_role = 'org_admin' where organization_id = '38000000-0000-0000-0000-0000000000a2' and user_id = '38000000-0000-0000-0000-000000000002' $$, 'promoting to org_admin is always allowed');
select lives_ok($$ update organization_members set org_role = 'billing_contact' where organization_id = '38000000-0000-0000-0000-0000000000a3' and user_id = '38000000-0000-0000-0000-000000000003' $$, 'a non-admin change inside a legacy org with no admin is not blocked');
select lives_ok($$ update organization_members set org_role = 'org_admin' where organization_id = '38000000-0000-0000-0000-0000000000a3' and user_id = '38000000-0000-0000-0000-000000000003' $$, 'a legacy org with no admin can be given one');

-- A client acting through the API is bound by the guard (auth.uid() = the org's own admin) ...
select set_config('app.current_user_id', '38000000-0000-0000-0000-000000000001', false);
set local role authenticated;
select throws_ok($$ update organization_members set org_role = 'project_contact' where organization_id = '38000000-0000-0000-0000-0000000000a1' and user_id = '38000000-0000-0000-0000-000000000001' $$,
  '23514', null, 'as the logged-in client admin, self-demotion of the sole admin is refused');
reset role;
-- ... but Dalolx team staff are exempt (they repair organizations).
insert into auth.users (id, email) values ('38000000-0000-0000-0000-000000000004','team@x');
insert into user_roles (user_id, role_id) select '38000000-0000-0000-0000-000000000004', id from roles where key = 'engineer';
select set_config('app.current_user_id', '38000000-0000-0000-0000-000000000004', false);
set local role authenticated;
select lives_ok($$ update organization_members set org_role = 'project_contact' where organization_id = '38000000-0000-0000-0000-0000000000a1' and user_id = '38000000-0000-0000-0000-000000000001' $$,
  'a Dalolx team member may still change any organization''s roles');
reset role;

-- DELETE is deliberately not guarded: account deletion (0040) must always be able to remove a membership.
select lives_ok($$ delete from organization_members where organization_id = '38000000-0000-0000-0000-0000000000a1' and user_id = '38000000-0000-0000-0000-000000000001' $$, 'removing the last admin by DELETE (account deletion path) is NOT blocked');

select * from finish();
rollback;
