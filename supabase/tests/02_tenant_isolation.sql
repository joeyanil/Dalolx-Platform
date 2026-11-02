-- pgTAP test: tenant isolation (Invariant 3)
begin;
select plan(4);

insert into auth.users (id, email) values
  ('20000000-0000-0000-0000-000000000001','clientA@test'),
  ('20000000-0000-0000-0000-000000000002','clientB@test');
insert into organizations (id, name, kind) values
  ('20000000-0000-0000-0000-0000000000a1','Org A','client'),
  ('20000000-0000-0000-0000-0000000000b1','Org B','client');
insert into organization_members (organization_id, user_id, org_role) values
  ('20000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-000000000001','org_admin'),
  ('20000000-0000-0000-0000-0000000000b1','20000000-0000-0000-0000-000000000002','org_admin');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('20000000-0000-0000-0000-0000000000c1','20000000-0000-0000-0000-0000000000a1','Project A','submitted','fixed_project','build_and_handoff'),
  ('20000000-0000-0000-0000-0000000000c2','20000000-0000-0000-0000-0000000000b1','Project B','submitted','fixed_project','build_and_handoff');

set session authorization authenticated;
select set_config('app.current_user_id', '20000000-0000-0000-0000-000000000001', false);
select is(
  (select count(*)::int from projects), 1,
  'org A member sees exactly one project'
);
select is(
  (select title from projects limit 1), 'Project A',
  'org A member sees only their own project, not org B''s'
);

select set_config('app.current_user_id', '20000000-0000-0000-0000-000000000002', false);
select is(
  (select count(*)::int from projects), 1,
  'org B member sees exactly one project'
);
select is(
  (select title from projects limit 1), 'Project B',
  'org B member sees only their own project, not org A''s'
);
reset session authorization;

select * from finish();
rollback;
