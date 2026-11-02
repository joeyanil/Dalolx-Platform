-- pgTAP: who can I message? (Phase 13 / Phase 5, migration 0059).
begin;
select plan(19);

insert into auth.users (id, email) values
  ('43000000-0000-0000-0000-000000000001','a1@a'), ('43000000-0000-0000-0000-000000000002','b1@b'), ('43000000-0000-0000-0000-000000000003','t1@d'), ('43000000-0000-0000-0000-000000000004','t2@d'), ('43000000-0000-0000-0000-000000000005','t3@d'), ('43000000-0000-0000-0000-000000000006','f@d')
on conflict do nothing;
insert into profiles (id, full_name, display_name) values
  ('43000000-0000-0000-0000-000000000001','Ann Client','  '), ('43000000-0000-0000-0000-000000000002','Bob Client',null), ('43000000-0000-0000-0000-000000000003','T One','Tina Team'), ('43000000-0000-0000-0000-000000000004','T Two',null), ('43000000-0000-0000-0000-000000000005','T Three',null), ('43000000-0000-0000-0000-000000000006','Founder',null)
on conflict (id) do update set full_name = excluded.full_name, display_name = excluded.display_name;
insert into system_owners (user_id, bootstrap) values ('43000000-0000-0000-0000-000000000006', true);
insert into user_roles (user_id, role_id) select u.id::uuid, r.id from (values
  ('43000000-0000-0000-0000-000000000003','engineer'), ('43000000-0000-0000-0000-000000000004','engineer'), ('43000000-0000-0000-0000-000000000005','engineer'), ('43000000-0000-0000-0000-000000000001','client'), ('43000000-0000-0000-0000-000000000002','client')) as u(id, k) join roles r on r.key = u.k::text;
insert into organizations (id, name, kind) values ('43000000-0000-0000-0000-0000000000a1','Acme','client'), ('43000000-0000-0000-0000-0000000000a2','Bolt','client');
insert into organization_members (organization_id, user_id, org_role) values ('43000000-0000-0000-0000-0000000000a1','43000000-0000-0000-0000-000000000001','org_admin'), ('43000000-0000-0000-0000-0000000000a2','43000000-0000-0000-0000-000000000002','org_admin');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('43000000-0000-0000-0000-0000000000b1','43000000-0000-0000-0000-0000000000a1','Site','in_progress','fixed_project','build_and_handoff'),
  ('43000000-0000-0000-0000-0000000000b2','43000000-0000-0000-0000-0000000000a1','Store','in_progress','fixed_project','build_and_handoff'),
  ('43000000-0000-0000-0000-0000000000b3','43000000-0000-0000-0000-0000000000a2','Portal','in_progress','fixed_project','build_and_handoff');
insert into project_members (project_id, user_id, role_on_project) values
  ('43000000-0000-0000-0000-0000000000b1','43000000-0000-0000-0000-000000000003','lead'), ('43000000-0000-0000-0000-0000000000b2','43000000-0000-0000-0000-000000000003','contributor'), ('43000000-0000-0000-0000-0000000000b3','43000000-0000-0000-0000-000000000004','lead');

select is(array(select user_id::text from fn_list_direct_message_targets('43000000-0000-0000-0000-000000000001') order by 1), array['43000000-0000-0000-0000-000000000003']::text[], 'a client sees only the team assigned to their own projects');
select is(array(select user_id::text from fn_list_direct_message_targets('43000000-0000-0000-0000-000000000002') order by 1), array['43000000-0000-0000-0000-000000000004']::text[], 'a client of another organization sees only their own team (tenant isolation)');
select is(array(select user_id::text from fn_list_direct_message_targets('43000000-0000-0000-0000-000000000003') order by 1), array['43000000-0000-0000-0000-000000000001']::text[], 'a team member sees only the client users of projects they are assigned to');
select is(array(select user_id::text from fn_list_direct_message_targets('43000000-0000-0000-0000-000000000004') order by 1), array['43000000-0000-0000-0000-000000000002']::text[], 'a different team member sees only their own client');
select is(array(select user_id::text from fn_list_direct_message_targets('43000000-0000-0000-0000-000000000005') order by 1), array[]::text[], 'an unassigned team member can message nobody');
select is(array(select user_id::text from fn_list_direct_message_targets('43000000-0000-0000-0000-000000000006') order by 1), array[]::text[], 'a founder who is not assigned to any project can message nobody (no directory)');
select is((select count(*)::int from fn_list_direct_message_targets('43000000-0000-0000-0000-000000000001') where user_id = '43000000-0000-0000-0000-000000000001'), 0, 'the actor is never in their own list');
select is((select name || '/' || role_label || '/' || array_to_string(projects, ',') from fn_list_direct_message_targets('43000000-0000-0000-0000-000000000001')), 'Tina Team/' || (select label from roles where key = 'engineer') || '/Site,Store', 'name, role label and BOTH shared projects come back in a single row');
select is((select name || '/' || role_label from fn_list_direct_message_targets('43000000-0000-0000-0000-000000000003')), 'Ann Client/Client', 'a client user is labelled Client and uses the display name when set');
select lives_ok($$ select fn_start_direct_conversation('43000000-0000-0000-0000-000000000003', '43000000-0000-0000-0000-000000000001') $$, 'everyone in the list can actually be messaged by the route function');
select throws_ok($$ select fn_start_direct_conversation('43000000-0000-0000-0000-000000000004', '43000000-0000-0000-0000-000000000001') $$, '42501', null, 'someone NOT in the list is refused by the route function (list and rule agree)');
select throws_ok($$ select fn_start_direct_conversation('43000000-0000-0000-0000-000000000001', '43000000-0000-0000-0000-000000000002') $$, '42501', null, 'client-to-client is refused, and is not listed');
insert into blocked_users (blocker_id, blocked_id) values ('43000000-0000-0000-0000-000000000001', '43000000-0000-0000-0000-000000000003');
select is(array(select user_id::text from fn_list_direct_message_targets('43000000-0000-0000-0000-000000000001') order by 1), array[]::text[], 'a person I blocked disappears from my list');
select is(array(select user_id::text from fn_list_direct_message_targets('43000000-0000-0000-0000-000000000003') order by 1), array[]::text[], 'and I disappear from theirs (blocking works in both directions)');
delete from blocked_users;
update profiles set suspended_at = now() where id = '43000000-0000-0000-0000-000000000003';
select is(array(select user_id::text from fn_list_direct_message_targets('43000000-0000-0000-0000-000000000001') order by 1), array[]::text[], 'a suspended account is not offered');
update profiles set suspended_at = null, anonymized_at = now() where id = '43000000-0000-0000-0000-000000000003';
select is(array(select user_id::text from fn_list_direct_message_targets('43000000-0000-0000-0000-000000000001') order by 1), array[]::text[], 'a deleted account is not offered');
update profiles set anonymized_at = null where id = '43000000-0000-0000-0000-000000000003';
select is(array(select user_id::text from fn_list_direct_message_targets('43000000-0000-0000-0000-000000000001') order by 1), array['43000000-0000-0000-0000-000000000003']::text[], 'reinstated, the person is offered again');
delete from project_members where project_id in ('43000000-0000-0000-0000-0000000000b1','43000000-0000-0000-0000-0000000000b2') and user_id = '43000000-0000-0000-0000-000000000003';
select is(array(select user_id::text from fn_list_direct_message_targets('43000000-0000-0000-0000-000000000001') order by 1), array[]::text[], 'removing the person from the projects removes them from the list');
select is((select count(*)::int from pg_proc p where p.pronamespace='public'::regnamespace and p.proname = 'fn_list_direct_message_targets' and p.prosecdef and not has_function_privilege('anon',p.oid,'EXECUTE') and not has_function_privilege('authenticated',p.oid,'EXECUTE') and has_function_privilege('service_role',p.oid,'EXECUTE')), 1, 'the list function is definer, closed to anon/authenticated, open to service_role');

select * from finish();
rollback;
