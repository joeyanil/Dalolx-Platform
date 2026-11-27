-- pgTAP: account suspension and reinstatement (Phase 13 / Phase 4, migration 0058).
begin;
select plan(35);

insert into auth.users (id, email) values
  ('42000000-0000-0000-0000-000000000001','owner@d'), ('42000000-0000-0000-0000-000000000002','founder@d'), ('42000000-0000-0000-0000-000000000003','founder2@d'), ('42000000-0000-0000-0000-000000000004','admin@d'), ('42000000-0000-0000-0000-000000000005','eng@d'),
  ('42000000-0000-0000-0000-000000000006','c1@a'), ('42000000-0000-0000-0000-000000000007','c2@a'), ('42000000-0000-0000-0000-000000000008','c3@a')
on conflict do nothing;
insert into profiles (id, full_name) values
  ('42000000-0000-0000-0000-000000000001','Owner'), ('42000000-0000-0000-0000-000000000002','Founder'), ('42000000-0000-0000-0000-000000000003','Founder Two'), ('42000000-0000-0000-0000-000000000004','Admin'), ('42000000-0000-0000-0000-000000000005','Engineer'),
  ('42000000-0000-0000-0000-000000000006','Client One'), ('42000000-0000-0000-0000-000000000007','Client Two'), ('42000000-0000-0000-0000-000000000008','Deleted Client')
on conflict (id) do update set full_name = excluded.full_name;
update profiles set anonymized_at = now() where id = '42000000-0000-0000-0000-000000000008';
insert into system_owners (user_id, bootstrap) values ('42000000-0000-0000-0000-000000000001', true);
insert into user_roles (user_id, role_id, approved_by) select u.id::uuid, r.id, '42000000-0000-0000-0000-000000000001' from (values
  ('42000000-0000-0000-0000-000000000002','founder'), ('42000000-0000-0000-0000-000000000003','founder')) as u(id, k) join roles r on r.key = u.k::text;
insert into user_roles (user_id, role_id) select u.id::uuid, r.id from (values
  ('42000000-0000-0000-0000-000000000004','admin'), ('42000000-0000-0000-0000-000000000005','engineer'),
  ('42000000-0000-0000-0000-000000000006','client'), ('42000000-0000-0000-0000-000000000007','client'), ('42000000-0000-0000-0000-000000000008','client')) as u(id, k) join roles r on r.key = u.k::text;
insert into organizations (id, name, kind) values ('42000000-0000-0000-0000-0000000000a1','Acme','client');
insert into organization_members (organization_id, user_id, org_role) values ('42000000-0000-0000-0000-0000000000a1','42000000-0000-0000-0000-000000000006','org_admin');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('42000000-0000-0000-0000-0000000000b1','42000000-0000-0000-0000-0000000000a1','Site','in_progress','fixed_project','build_and_handoff');

select throws_ok($$select fn_check_account_action('42000000-0000-0000-0000-000000000004','42000000-0000-0000-0000-000000000006','client','suspend')$$, '42501', null, 'the admin role alone cannot suspend a client');
select throws_ok($$select fn_check_account_action('42000000-0000-0000-0000-000000000005','42000000-0000-0000-0000-000000000006','client','suspend')$$, '42501', null, 'an engineer cannot suspend a client');
select throws_ok($$select fn_check_account_action('42000000-0000-0000-0000-000000000007','42000000-0000-0000-0000-000000000006','client','suspend')$$, '42501', null, 'a client cannot suspend another client');
select throws_ok($$select fn_check_account_action('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000002','team','suspend')$$, '22023', null, 'nobody can suspend their own account');
select throws_ok($$select fn_check_account_action('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000001','team','suspend')$$, '42501', null, 'the owner can never be suspended');
select throws_ok($$select fn_check_account_action('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000003','team','suspend')$$, '42501', null, 'a founder cannot suspend a peer founder');
select lives_ok($$select fn_check_account_action('42000000-0000-0000-0000-000000000001','42000000-0000-0000-0000-000000000003','team','suspend')$$, 'the owner may suspend a founder');
select throws_ok($$select fn_check_account_action('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-0000000000ff','client','suspend')$$, 'P0002', null, 'an unknown account is a not-found');
select throws_ok($$select fn_check_account_action('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000005','client','suspend')$$, '22023', null, 'the client screen cannot reach a team member');
select throws_ok($$select fn_check_account_action('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000006','team','suspend')$$, '22023', null, 'the team screen cannot reach a client');
select throws_ok($$select fn_check_account_action('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000006','everyone','suspend')$$, '22023', null, 'an unknown kind is refused');
select throws_ok($$select fn_check_account_action('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000006','client','delete')$$, '22023', null, 'an unknown action is refused');
select is((select count(*)::int from profiles where suspended_at is not null), 0, 'every refusal left no flag behind');
select lives_ok($$select fn_suspend_account('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000006','client','  billing dispute, see ticket  ')$$, 'a founder suspends a client');
select is((select suspended_by::text || '/' || suspension_reason from profiles where id='42000000-0000-0000-0000-000000000006'), '42000000-0000-0000-0000-000000000002/billing dispute, see ticket', 'who and why are recorded, trimmed');
select throws_ok($$select fn_suspend_account('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000006','client',null)$$, '55000', null, 'suspending an already-suspended account is a conflict');
select throws_ok($$select fn_suspend_account('42000000-0000-0000-0000-000000000001','42000000-0000-0000-0000-000000000006','client',null)$$, '55000', null, 'even the owner cannot suspend twice');
select throws_ok($$select fn_suspend_account('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000007','client',repeat('x',501))$$, '22023', null, 'a reason over 500 characters is refused');
select is((select count(*)::int from profiles where suspended_at is not null), 1, 'the refused calls changed nothing');
select lives_ok($$select fn_suspend_account('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000007','client','   ')$$, 'a blank reason is accepted');
select is((select suspension_reason is null from profiles where id='42000000-0000-0000-0000-000000000007'), true, 'a blank reason is stored as nothing');
select is((select (select status::text from projects where id='42000000-0000-0000-0000-0000000000b1') || '/' || (select count(*) from organization_members where user_id='42000000-0000-0000-0000-000000000006')), 'in_progress/1', 'suspension leaves the projects and memberships untouched');
select throws_ok($$select fn_reinstate_account('42000000-0000-0000-0000-000000000004','42000000-0000-0000-0000-000000000006','client')$$, '42501', null, 'the admin role alone cannot reinstate');
select throws_ok($$select fn_reinstate_account('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000005','client')$$, '22023', null, 'reinstating via the client screen cannot reach a team member');
select lives_ok($$select fn_reinstate_account('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000006','client')$$, 'a founder reinstates a client');
select is((select (suspended_at is null and suspended_by is null and suspension_reason is null) from profiles where id='42000000-0000-0000-0000-000000000006'), true, 'reinstating clears all three fields');
select throws_ok($$select fn_reinstate_account('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000006','client')$$, '55000', null, 'reinstating an account that is not suspended is a conflict');
select throws_ok($$select fn_suspend_account('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000008','client',null)$$, '55000', null, 'a deleted account cannot be suspended');
update profiles set suspended_at = now() where id = '42000000-0000-0000-0000-000000000008';
select throws_ok($$select fn_reinstate_account('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000008','client')$$, '55000', null, 'a deleted account can never be reinstated');
select lives_ok($$select fn_suspend_account('42000000-0000-0000-0000-000000000001','42000000-0000-0000-0000-000000000003','team',null)$$, 'the owner suspends a founder');
select throws_ok($$select fn_reinstate_account('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000003','team')$$, '42501', null, 'a founder cannot reinstate a peer founder');
select lives_ok($$select fn_reinstate_account('42000000-0000-0000-0000-000000000001','42000000-0000-0000-0000-000000000003','team')$$, 'the owner reinstates a founder');
select lives_ok($$select fn_suspend_account('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000005','team',null)$$, 'a founder suspends a team member');
select lives_ok($$select fn_reinstate_account('42000000-0000-0000-0000-000000000002','42000000-0000-0000-0000-000000000005','team')$$, 'a founder reinstates a team member');
select is((select count(*)::int from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('fn_check_account_action','fn_suspend_account','fn_reinstate_account') and p.prosecdef and not has_function_privilege('anon',p.oid,'EXECUTE') and not has_function_privilege('authenticated',p.oid,'EXECUTE') and has_function_privilege('service_role',p.oid,'EXECUTE')), 3, 'all three functions are definer, closed to anon/authenticated, open to service_role');

select * from finish();
rollback;
