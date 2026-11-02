-- pgTAP: client-visible timeline and project team card (Phase 13 / Phase 6, migration 0060).
begin;
select plan(21);

insert into auth.users (id, email) values ('44000000-0000-0000-0000-000000000001','a1@a'), ('44000000-0000-0000-0000-000000000002','a2@x'), ('44000000-0000-0000-0000-000000000003','b1@b'), ('44000000-0000-0000-0000-000000000004','t1@d'), ('44000000-0000-0000-0000-000000000005','t2@d'), ('44000000-0000-0000-0000-000000000006','t3@d'), ('44000000-0000-0000-0000-000000000007','t4@d') on conflict do nothing;
insert into profiles (id, full_name, display_name) values
  ('44000000-0000-0000-0000-000000000001','Ann Client',null), ('44000000-0000-0000-0000-000000000002','Stranger',null), ('44000000-0000-0000-0000-000000000003','Bob Client',null),
  ('44000000-0000-0000-0000-000000000004','Lena Lead','  '), ('44000000-0000-0000-0000-000000000005','Cody Contrib',null), ('44000000-0000-0000-0000-000000000006','Unassigned Uma',null), ('44000000-0000-0000-0000-000000000007','Hidden Hal',null)
on conflict (id) do update set full_name = excluded.full_name, display_name = excluded.display_name;
update profiles set full_name = 'Lena Lead', display_name = null where id = '44000000-0000-0000-0000-000000000004';
insert into user_roles (user_id, role_id) select u.id::uuid, r.id from (values
  ('44000000-0000-0000-0000-000000000004','engineer'), ('44000000-0000-0000-0000-000000000005','engineer'), ('44000000-0000-0000-0000-000000000006','engineer'), ('44000000-0000-0000-0000-000000000007','engineer'), ('44000000-0000-0000-0000-000000000001','client'), ('44000000-0000-0000-0000-000000000002','client'), ('44000000-0000-0000-0000-000000000003','client')) as u(id, k) join roles r on r.key = u.k::text;
insert into organizations (id, name, kind) values ('44000000-0000-0000-0000-0000000000a1','Acme','client'), ('44000000-0000-0000-0000-0000000000a2','Bolt','client');
insert into organization_members (organization_id, user_id, org_role) values ('44000000-0000-0000-0000-0000000000a1','44000000-0000-0000-0000-000000000001','org_admin'), ('44000000-0000-0000-0000-0000000000a2','44000000-0000-0000-0000-000000000003','org_admin');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('44000000-0000-0000-0000-0000000000b1','44000000-0000-0000-0000-0000000000a1','Site','in_progress','fixed_project','build_and_handoff'), ('44000000-0000-0000-0000-0000000000b2','44000000-0000-0000-0000-0000000000a2','Portal','submitted','fixed_project','build_and_handoff');
insert into project_members (project_id, user_id, role_on_project) values ('44000000-0000-0000-0000-0000000000b1','44000000-0000-0000-0000-000000000004','lead'), ('44000000-0000-0000-0000-0000000000b1','44000000-0000-0000-0000-000000000005','contributor'), ('44000000-0000-0000-0000-0000000000b1','44000000-0000-0000-0000-000000000007','contributor');
insert into team_members (user_id, name, title, is_public) values ('44000000-0000-0000-0000-000000000004','Lena Lead','Head of Engineering', true), ('44000000-0000-0000-0000-000000000007','Hidden Hal','Secret title', false);
insert into project_status_history (project_id, from_status, to_status, actor_id, reason, created_at) values
  ('44000000-0000-0000-0000-0000000000b1', null, 'submitted', '44000000-0000-0000-0000-000000000001', null, now() - interval '3 days'),
  ('44000000-0000-0000-0000-0000000000b1', 'submitted', 'under_review', '44000000-0000-0000-0000-000000000004', 'internal: looks risky', now() - interval '2 days'),
  ('44000000-0000-0000-0000-0000000000b1', 'under_review', 'in_progress', '44000000-0000-0000-0000-000000000004', null, now() - interval '1 day'),
  ('44000000-0000-0000-0000-0000000000b2', null, 'submitted', '44000000-0000-0000-0000-000000000003', null, now());

select is((select count(*)::int from fn_project_timeline('44000000-0000-0000-0000-000000000001','44000000-0000-0000-0000-0000000000b1')), 3, 'a member of the organization gets the whole timeline');
select is((select string_agg(to_status::text, ',' order by created_at) from fn_project_timeline('44000000-0000-0000-0000-000000000001','44000000-0000-0000-0000-0000000000b1')), 'submitted,under_review,in_progress', 'in order, status names only');
select is((select pg_get_function_result('fn_project_timeline(uuid,uuid)'::regprocedure)), 'TABLE(to_status project_status, created_at timestamp with time zone)', 'the timeline result has NO actor and NO reason column');
select is((select count(*)::int from fn_project_timeline('44000000-0000-0000-0000-000000000004','44000000-0000-0000-0000-0000000000b1')), 3, 'a team member can read the same anonymous timeline');
select throws_ok($$select * from fn_project_timeline('44000000-0000-0000-0000-000000000003','44000000-0000-0000-0000-0000000000b1')$$, '42501', null, 'a client of ANOTHER organization is refused');
select throws_ok($$select * from fn_project_timeline('44000000-0000-0000-0000-000000000002','44000000-0000-0000-0000-0000000000b1')$$, '42501', null, 'a stranger is refused');
select throws_ok($$select * from fn_project_timeline('44000000-0000-0000-0000-000000000001','44000000-0000-0000-0000-0000000000ff')$$, 'P0002', null, 'an unknown project is a not-found');
select is((select count(*)::int from fn_project_timeline('44000000-0000-0000-0000-000000000003','44000000-0000-0000-0000-0000000000b2')), 1, 'the other organization sees only the history of its own project');
select is((select pg_get_function_result('fn_project_team(uuid,uuid)'::regprocedure)), 'TABLE(display_name text, role_label text, job_title text)', 'the team card result has exactly name, role and title: no email, phone, id or permissions');
select is((select string_agg(display_name || '/' || role_label || '/' || coalesce(job_title,'-'), ' | ') from fn_project_team('44000000-0000-0000-0000-000000000001','44000000-0000-0000-0000-0000000000b1')), 'Lena Lead/'||(select label from roles where key='engineer')||'/Head of Engineering | Cody Contrib/'||(select label from roles where key='engineer')||'/- | Hidden Hal/'||(select label from roles where key='engineer')||'/-', 'assigned people only: lead first, display name, role label, public job title (or none)');
select is((select count(*)::int from fn_project_team('44000000-0000-0000-0000-000000000001','44000000-0000-0000-0000-0000000000b1') where display_name like 'Unassigned%'), 0, 'a team member who is NOT assigned never appears');
select is((select job_title is null from fn_project_team('44000000-0000-0000-0000-000000000001','44000000-0000-0000-0000-0000000000b1') where display_name = 'Hidden Hal'), true, 'a title marked private on the team page is not exposed (the assigned person still appears, without a title)');
select throws_ok($$select * from fn_project_team('44000000-0000-0000-0000-000000000003','44000000-0000-0000-0000-0000000000b1')$$, '42501', null, 'a client of another organization cannot read the team card');
select throws_ok($$select * from fn_project_team('44000000-0000-0000-0000-000000000004','44000000-0000-0000-0000-0000000000b1')$$, '42501', null, 'the card is for the client organization (a team member is refused)');
select throws_ok($$select * from fn_project_team('44000000-0000-0000-0000-000000000001','44000000-0000-0000-0000-0000000000ff')$$, 'P0002', null, 'an unknown project is a not-found');
update profiles set suspended_at = now() where id = '44000000-0000-0000-0000-000000000005';
select is((select count(*)::int from fn_project_team('44000000-0000-0000-0000-000000000001','44000000-0000-0000-0000-0000000000b1')), 2, 'a suspended team member is not shown to the client');
update profiles set suspended_at = null, anonymized_at = now() where id = '44000000-0000-0000-0000-000000000005';
select is((select count(*)::int from fn_project_team('44000000-0000-0000-0000-000000000001','44000000-0000-0000-0000-0000000000b1')), 2, 'nor is a deleted one');
select is((select count(*)::int from fn_project_team('44000000-0000-0000-0000-000000000003','44000000-0000-0000-0000-0000000000b2')), 0, 'a project with nobody assigned returns an empty card (the page shows its own placeholder text)');
set local role authenticated;
select set_config('app.current_user_id', '44000000-0000-0000-0000-000000000001', false);
select is((select count(*)::int from project_status_history), 0, 'a client can no longer read the raw history table (actor and reason stay private)');
reset role;
select set_config('app.current_user_id', '44000000-0000-0000-0000-000000000004', false);
set local role authenticated;
select is((select count(*)::int from project_status_history where reason is not null), 1, 'the team still reads the full history, reasons included');
reset role;
select is((select count(*)::int from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('fn_project_timeline','fn_project_team') and p.prosecdef and not has_function_privilege('anon',p.oid,'EXECUTE') and not has_function_privilege('authenticated',p.oid,'EXECUTE') and has_function_privilege('service_role',p.oid,'EXECUTE')), 2, 'both functions are definer, closed to anon/authenticated, open to service_role');

select * from finish();
rollback;
