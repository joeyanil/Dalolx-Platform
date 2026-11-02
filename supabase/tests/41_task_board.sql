-- pgTAP: internal task board (Phase 13 / Phase 3, migration 0057).
begin;
select plan(41);

insert into auth.users (id, email) values
  ('41000000-0000-0000-0000-000000000001','owner@d'),   ('41000000-0000-0000-0000-000000000002','pm@d'),
  ('41000000-0000-0000-0000-000000000003','eng1@d'),    ('41000000-0000-0000-0000-000000000004','eng2@d'),
  ('41000000-0000-0000-0000-000000000005','client@a');
insert into system_owners (user_id, bootstrap) values ('41000000-0000-0000-0000-000000000001', true);   -- owner with NO role row
insert into user_roles (user_id, role_id) select '41000000-0000-0000-0000-000000000002', id from roles where key = 'project_manager';
insert into user_roles (user_id, role_id) select '41000000-0000-0000-0000-000000000003', id from roles where key = 'engineer';
insert into user_roles (user_id, role_id) select '41000000-0000-0000-0000-000000000004', id from roles where key = 'engineer';
insert into user_roles (user_id, role_id) select '41000000-0000-0000-0000-000000000005', id from roles where key = 'client';
insert into organizations (id, name, kind) values ('41000000-0000-0000-0000-0000000000a1','Acme','client');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('41000000-0000-0000-0000-0000000000b1','41000000-0000-0000-0000-0000000000a1','Live','in_progress','fixed_project','build_and_handoff');

-- ---------- create ----------
select throws_ok($$ select fn_create_task('41000000-0000-0000-0000-000000000003','41000000-0000-0000-0000-0000000000b1','Write tests',null,null) $$, '42501', null, 'an engineer cannot create a task');
select throws_ok($$ select fn_create_task('41000000-0000-0000-0000-000000000005','41000000-0000-0000-0000-0000000000b1','Write tests',null,null) $$, '42501', null, 'a client cannot create a task');
select throws_ok($$ select fn_create_task('41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000b1','x',null,null) $$, '22023', null, 'a one-character title is refused');
select throws_ok($$ select fn_create_task('41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000b1','   ',null,null) $$, '22023', null, 'a blank title is refused');
select throws_ok($$ select fn_create_task('41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000b1',repeat('x',141),null,null) $$, '22023', null, 'a title over 140 characters is refused');
select throws_ok($$ select fn_create_task('41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000b1','Old task',null,date '2019-12-31') $$, '22023', null, 'a due date before 2020 is refused');
select throws_ok($$ select fn_create_task('41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000ff','Write tests',null,null) $$, 'P0002', null, 'an unknown project is a not-found');
select throws_ok($$ select fn_create_task('41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000b1','Write tests','41000000-0000-0000-0000-000000000005',null) $$, '23514', null, 'a client cannot be assigned a task');
select is((select count(*)::int from project_tasks), 0, 'every refusal left no row behind');
select lives_ok($$ select fn_create_task('41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000b1','  Write tests  ','41000000-0000-0000-0000-000000000003',date '2026-12-01') $$, 'a project manager creates an assigned task');
select is((select title || '/' || status || '/' || assignee_id::text from project_tasks), 'Write tests/todo/41000000-0000-0000-0000-000000000003', 'title is trimmed, status starts as todo, assignee stored');
select lives_ok($$ select fn_create_task('41000000-0000-0000-0000-000000000001','41000000-0000-0000-0000-0000000000b1','Owner-created task',null,null) $$, 'the owner (no role row) can create a task');

-- ---------- update ----------
insert into project_tasks (id, project_id, title, status, created_at, updated_at)
  values ('41000000-0000-0000-0000-0000000000c1','41000000-0000-0000-0000-0000000000b1','Unassigned task','todo','2026-01-01','2026-01-01');
select throws_ok($$ select fn_update_task('41000000-0000-0000-0000-000000000003','41000000-0000-0000-0000-0000000000c1','New title',null,null) $$, '42501', null, 'an engineer cannot edit a task (even to reassign)');
select throws_ok($$ select fn_update_task('41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000c1','x',null,null) $$, '22023', null, 'an edited title must still be 2-140 characters');
select throws_ok($$ select fn_update_task('41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000ee','New title',null,null) $$, 'P0002', null, 'an unknown task is a not-found');
select throws_ok($$ select fn_update_task('41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000c1','New title','41000000-0000-0000-0000-000000000005',null) $$, '23514', null, 'reassigning to a client is refused');
select is((select fn_update_task('41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000c1','New title','41000000-0000-0000-0000-000000000004',date '2026-11-30')), null, 'the first assignment reports no previous assignee');
select is((select fn_update_task('41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000c1','New title','41000000-0000-0000-0000-000000000003',null)::text), '41000000-0000-0000-0000-000000000004', 'a reassignment returns the previous assignee');
select is((select title || '/' || assignee_id::text || '/' || coalesce(due_date::text,'none') from project_tasks where id='41000000-0000-0000-0000-0000000000c1'), 'New title/41000000-0000-0000-0000-000000000003/none', 'title, assignee and due date were updated');
select ok((select updated_at > '2026-01-01' from project_tasks where id='41000000-0000-0000-0000-0000000000c1'), 'the trigger kept updated_at current');

-- ---------- status ----------
select throws_ok($$ select fn_set_task_status('41000000-0000-0000-0000-000000000003','41000000-0000-0000-0000-0000000000c1','finished') $$, '22023', null, 'an unknown status is refused');
select throws_ok($$ select fn_set_task_status('41000000-0000-0000-0000-000000000003','41000000-0000-0000-0000-0000000000ee','done') $$, 'P0002', null, 'an unknown task is a not-found');
select throws_ok($$ select fn_set_task_status('41000000-0000-0000-0000-000000000004','41000000-0000-0000-0000-0000000000c1','done') $$, '42501', null, 'another engineer cannot move someone else''s task');
select throws_ok($$ select fn_set_task_status('41000000-0000-0000-0000-000000000005','41000000-0000-0000-0000-0000000000c1','done') $$, '42501', null, 'a client cannot move a task');
select is((select fn_set_task_status('41000000-0000-0000-0000-000000000003','41000000-0000-0000-0000-0000000000c1','in_progress')), 'todo', 'the assignee moves their own task and gets the previous status back');
select is((select status from project_tasks where id='41000000-0000-0000-0000-0000000000c1'), 'in_progress', 'the status changed');
select lives_ok($$ select fn_set_task_status('41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000c1','done') $$, 'a project manager moves any task');
select lives_ok($$ select fn_set_task_status('41000000-0000-0000-0000-000000000001','41000000-0000-0000-0000-0000000000c1','todo') $$, 'the owner moves any task');
insert into project_tasks (id, project_id, title) values ('41000000-0000-0000-0000-0000000000c2','41000000-0000-0000-0000-0000000000b1','Nobody owns this');
select throws_ok($$ select fn_set_task_status('41000000-0000-0000-0000-000000000003','41000000-0000-0000-0000-0000000000c2','done') $$, '42501', null, 'an unassigned task can only be moved by a manager');

-- ---------- delete ----------
select throws_ok($$ select fn_delete_task('41000000-0000-0000-0000-000000000003','41000000-0000-0000-0000-0000000000c2') $$, '42501', null, 'an engineer cannot delete a task, even their own');
select throws_ok($$ select fn_delete_task('41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000ee') $$, 'P0002', null, 'deleting an unknown task is a not-found');
select lives_ok($$ select fn_delete_task('41000000-0000-0000-0000-000000000002','41000000-0000-0000-0000-0000000000c2') $$, 'a project manager deletes a task');
select is((select count(*)::int from project_tasks where id='41000000-0000-0000-0000-0000000000c2'), 0, 'it is gone');

-- ---------- constraints and the trigger hold for direct writes too ----------
select throws_ok($$ insert into project_tasks (project_id, title, status) values ('41000000-0000-0000-0000-0000000000b1','Odd status','blocked') $$, '23514', null, 'the CHECK refuses an unknown status');
select throws_ok($$ insert into project_tasks (project_id, title, assignee_id) values ('41000000-0000-0000-0000-0000000000b1','To a client','41000000-0000-0000-0000-000000000005') $$, '23514', null, 'the trigger refuses a non-team assignee on a direct insert');
select throws_ok($$ update project_tasks set assignee_id = '41000000-0000-0000-0000-000000000005' where id='41000000-0000-0000-0000-0000000000c1' $$, '23514', null, 'the trigger refuses a non-team assignee on a direct update');

-- ---------- privileges and RLS ----------
select is_empty($$ select p.proname from pg_proc p where p.pronamespace='public'::regnamespace
  and p.proname in ('fn_create_task','fn_update_task','fn_set_task_status','fn_delete_task')
  and (not p.prosecdef or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE')
       or not has_function_privilege('service_role',p.oid,'EXECUTE')) $$, 'the four functions are definer, closed to anon/authenticated, open to service_role');
select is((select count(*)::int from information_schema.role_table_grants where table_name='project_tasks' and grantee in ('authenticated','anon') and privilege_type in ('INSERT','UPDATE','DELETE')), 0, 'authenticated/anon hold no write privilege on project_tasks');

select set_config('app.current_user_id', '41000000-0000-0000-0000-000000000003', false);
set local role authenticated;
select ok((select count(*)::int from project_tasks) >= 2, 'a team member reads the tasks');
select throws_ok($$ update project_tasks set status = 'done' where id='41000000-0000-0000-0000-0000000000c1' $$, '42501', null, 'a team member cannot update directly (only through the route)');
reset role;

select set_config('app.current_user_id', '41000000-0000-0000-0000-000000000005', false);
set local role authenticated;
select is((select count(*)::int from project_tasks), 0, 'a client sees no task at all');
reset role;

select * from finish();
rollback;
