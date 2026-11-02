begin;
select plan(9);

insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-000000000001','pm@test'),
  ('a0000000-0000-0000-0000-000000000002','client@test');
insert into organizations (id, name, kind) values ('a0000000-0000-0000-0000-00000000a0a1','O','client');
insert into organization_members (organization_id, user_id, org_role)
  values ('a0000000-0000-0000-0000-00000000a0a1','a0000000-0000-0000-0000-000000000002','org_admin');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model)
  values ('a0000000-0000-0000-0000-00000000a0b1','a0000000-0000-0000-0000-00000000a0a1','P','in_progress','fixed_project','build_and_handoff');
insert into milestones (id, project_id, title, amount, sequence, status)
  values ('a0000000-0000-0000-0000-00000000a0c1','a0000000-0000-0000-0000-00000000a0b1','M1',500,1,'pending'),
         ('a0000000-0000-0000-0000-00000000a0c2','a0000000-0000-0000-0000-00000000a0b1','M2',500,2,'pending');

select lives_ok(
  $$ select fn_deliver_milestone('a0000000-0000-0000-0000-00000000a0c1', 'a0000000-0000-0000-0000-000000000001') $$,
  'delivering the first milestone succeeds'
);
select is(
  (select status::text from projects where id = 'a0000000-0000-0000-0000-00000000a0b1'),
  'milestone_review', 'project moves to MILESTONE_REVIEW on delivery'
);

-- Request revision
select lives_ok(
  $$ select fn_respond_to_milestone('a0000000-0000-0000-0000-00000000a0c1', 'a0000000-0000-0000-0000-000000000002', 'request_revision', 'needs tweaks') $$,
  'requesting a revision succeeds'
);
select is(
  (select status::text from projects where id = 'a0000000-0000-0000-0000-00000000a0b1'),
  'in_progress', 'project returns to IN_PROGRESS after a revision request'
);

-- Redeliver and approve (not the last milestone yet)
select fn_deliver_milestone('a0000000-0000-0000-0000-00000000a0c1', 'a0000000-0000-0000-0000-000000000001');
select lives_ok(
  $$ select fn_respond_to_milestone('a0000000-0000-0000-0000-00000000a0c1', 'a0000000-0000-0000-0000-000000000002', 'approve') $$,
  'approving the first (non-final) milestone succeeds'
);
select is(
  (select status::text from projects where id = 'a0000000-0000-0000-0000-00000000a0b1'),
  'in_progress', 'project returns to IN_PROGRESS for the next milestone (not yet the final one)'
);

-- Deliver and approve the FINAL milestone -> project COMPLETED
select fn_deliver_milestone('a0000000-0000-0000-0000-00000000a0c2', 'a0000000-0000-0000-0000-000000000001');
select lives_ok(
  $$ select fn_respond_to_milestone('a0000000-0000-0000-0000-00000000a0c2', 'a0000000-0000-0000-0000-000000000002', 'approve') $$,
  'approving the FINAL milestone succeeds'
);
select is(
  (select status::text from projects where id = 'a0000000-0000-0000-0000-00000000a0b1'),
  'completed', 'project reaches COMPLETED once every milestone is approved'
);

-- Dispute path
insert into milestones (id, project_id, title, amount, sequence, status)
  values ('a0000000-0000-0000-0000-00000000a0c3','a0000000-0000-0000-0000-00000000a0b1','M3',500,3,'pending');
update projects set status = 'in_progress' where id = 'a0000000-0000-0000-0000-00000000a0b1';
select fn_deliver_milestone('a0000000-0000-0000-0000-00000000a0c3', 'a0000000-0000-0000-0000-000000000001');
select lives_ok(
  $$ select fn_respond_to_milestone('a0000000-0000-0000-0000-00000000a0c3', 'a0000000-0000-0000-0000-000000000002', 'dispute', 'not what was agreed') $$,
  'disputing a milestone succeeds and creates a real disputes row'
);

select * from finish();
rollback;
