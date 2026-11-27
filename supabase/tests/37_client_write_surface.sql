-- pgTAP: what a logged-in or anonymous CLIENT can write straight through the database API (Phase 12, migration 0053).
-- Each block is an attack that SUCCEEDED before 0053. The legitimate paths are asserted to keep working.
begin;
select plan(20);

insert into auth.users (id, email) values
  ('37000000-0000-0000-0000-000000000001','admin@a'), ('37000000-0000-0000-0000-000000000002','contact@a'), ('37000000-0000-0000-0000-000000000003','admin@b'), ('37000000-0000-0000-0000-000000000009','victim');
insert into organizations (id, name, kind) values ('37000000-0000-0000-0000-0000000000a1','A','client'), ('37000000-0000-0000-0000-0000000000a2','B','client');
insert into organization_members (organization_id, user_id, org_role) values
  ('37000000-0000-0000-0000-0000000000a1','37000000-0000-0000-0000-000000000001','org_admin'),
  ('37000000-0000-0000-0000-0000000000a1','37000000-0000-0000-0000-000000000002','project_contact'),
  ('37000000-0000-0000-0000-0000000000a2','37000000-0000-0000-0000-000000000003','org_admin');
insert into profiles (id, full_name) values ('37000000-0000-0000-0000-000000000001','Admin A') on conflict do nothing
  on conflict (id) do update set full_name = excluded.full_name;
insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('37000000-0000-0000-0000-0000000000b1','37000000-0000-0000-0000-0000000000a1','A-early','submitted','fixed_project','build_and_handoff'),
  ('37000000-0000-0000-0000-0000000000b2','37000000-0000-0000-0000-0000000000a1','A-live','milestone_review','fixed_project','build_and_handoff'),
  ('37000000-0000-0000-0000-0000000000b3','37000000-0000-0000-0000-0000000000a2','B-live','in_progress','fixed_project','build_and_handoff');
insert into project_requirements (project_id, business_goal) values
  ('37000000-0000-0000-0000-0000000000b1','goal'), ('37000000-0000-0000-0000-0000000000b2','agreed goal');
insert into milestones (id, project_id, title, amount, sequence, status, client_response) values
  ('37000000-0000-0000-0000-0000000000c2','37000000-0000-0000-0000-0000000000b2','M',100,1,'milestone_review','pending');
insert into payments (id, organization_id, method, amount, currency, status, submitted_by) values
  ('37000000-0000-0000-0000-0000000000e2','37000000-0000-0000-0000-0000000000a2','cbe',700,'USD','verified','37000000-0000-0000-0000-000000000003');

-- ===== anonymous =====
set local role anon;
select throws_ok($$ insert into organizations (name, kind) values ('Spam','client') $$, '42501', null, 'anonymous cannot create organizations (they could before 0053)');
reset role;

-- ===== a client org_admin of org A =====
select set_config('app.current_user_id', '37000000-0000-0000-0000-000000000001', false);
set local role authenticated;

select throws_ok($$ insert into organizations (name, kind) values ('Fake','dalolx') $$, '42501', null, 'a logged-in client cannot create an organization (incl. kind dalolx)');
select throws_ok($$ insert into change_requests (project_id, requested_by, description, status) values ('37000000-0000-0000-0000-0000000000b2','37000000-0000-0000-0000-000000000001','free work','approved') $$, '42501', null, 'cannot fabricate an APPROVED change request');
select throws_ok($$ insert into change_requests (project_id, requested_by, description) values ('37000000-0000-0000-0000-0000000000b2','37000000-0000-0000-0000-000000000002','as someone else') $$, '42501', null, 'nor file one in another user''s name');
select throws_ok($$ insert into change_requests (project_id, requested_by, description) values ('37000000-0000-0000-0000-0000000000b3','37000000-0000-0000-0000-000000000001','other org''s project') $$, '42501', null, 'nor on another organization''s project');
select lives_ok($$ insert into change_requests (project_id, requested_by, description) values ('37000000-0000-0000-0000-0000000000b2','37000000-0000-0000-0000-000000000001','please add x') $$, 'but a normal pending change request still works');

select throws_ok($$ insert into files (uploaded_by, category, storage_key, mime_type, size_bytes, lifecycle_state) values ('37000000-0000-0000-0000-000000000001','contract_legal','chosen/key','application/pdf',1,'active') $$, '42501', null, 'cannot create a file record (let alone an active one with a chosen storage key)');
select throws_ok($$ update files set lifecycle_state = 'active' $$, '42501', null, 'nor flip a file to active');
select throws_ok($$ insert into milestone_reviews (milestone_id, reviewed_by, decision) values ('37000000-0000-0000-0000-0000000000c2','37000000-0000-0000-0000-000000000001','approved') $$, '42501', null, 'cannot fabricate a milestone review');
select throws_ok($$ insert into revision_requests (milestone_id, requested_by, description) values ('37000000-0000-0000-0000-0000000000c2','37000000-0000-0000-0000-000000000001','x') $$, '42501', null, 'nor a revision request');

select throws_ok($$ insert into payments (organization_id, method, amount, currency, status, submitted_by) values ('37000000-0000-0000-0000-0000000000a1','cbe',99999,'USD','verified','37000000-0000-0000-0000-000000000001') $$, '42501', null, 'cannot insert a pre-verified payment');
select throws_ok($$ insert into payments (organization_id, method, amount, currency, status, submitted_by) values ('37000000-0000-0000-0000-0000000000a1','cbe',5,'USD','submitted','37000000-0000-0000-0000-000000000009') $$, '42501', null, 'nor a payment submitted in someone else''s name');
select lives_ok($$ insert into payments (organization_id, method, amount, currency, status, submitted_by) values ('37000000-0000-0000-0000-0000000000a1','cbe',5,'USD','submitted','37000000-0000-0000-0000-000000000001') $$, 'a genuine payment submission still works');
select is((select count(*)::int from payments where organization_id = '37000000-0000-0000-0000-0000000000a2'), 0, 'and another organization''s payments are invisible');

select throws_ok($$ insert into organization_members (organization_id, user_id, org_role) values ('37000000-0000-0000-0000-0000000000a1','37000000-0000-0000-0000-000000000009','project_contact') $$, '42501', null, 'an org_admin cannot add an arbitrary user to their org without an invitation');
select throws_ok($$ update profiles set anonymized_at = now() where id = '37000000-0000-0000-0000-000000000001' $$, '42501', null, 'a user cannot edit protected profile columns (anonymized_at)');
select lives_ok($$ update profiles set full_name = 'Admin A2' where id = '37000000-0000-0000-0000-000000000001' $$, 'but can edit their own name');

-- requirements: editable while scoping, frozen once the project is live
update project_requirements set business_goal = 'tampered' where project_id = '37000000-0000-0000-0000-0000000000b2';
update project_requirements set business_goal = 'edited while scoping' where project_id = '37000000-0000-0000-0000-0000000000b1';
reset role;
select is((select business_goal from project_requirements where project_id = '37000000-0000-0000-0000-0000000000b2'), 'agreed goal', 'requirements of a live project cannot be rewritten by the client');
select is((select business_goal from project_requirements where project_id = '37000000-0000-0000-0000-0000000000b1'), 'edited while scoping', 'but can be edited while the project is still being scoped');

-- ===== a plain project_contact cannot promote themselves =====
select set_config('app.current_user_id', '37000000-0000-0000-0000-000000000002', false);
set local role authenticated;
update organization_members set org_role = 'org_admin' where user_id = '37000000-0000-0000-0000-000000000002';
reset role;
select is((select org_role from organization_members where user_id = '37000000-0000-0000-0000-000000000002'), 'project_contact', 'a project_contact cannot make themselves org_admin');

select * from finish();
rollback;
