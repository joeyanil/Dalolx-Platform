-- pgTAP: hold / resume / reminder-ladder bookkeeping (Phase 11, migration 0046; Master Spec §5.3).
begin;
select plan(18);

insert into auth.users (id, email) values ('31000000-0000-0000-0000-000000000001','pm@test');
insert into organizations (id, name, kind) values ('31000000-0000-0000-0000-0000000000a1','O','client');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('31000000-0000-0000-0000-0000000000b1','31000000-0000-0000-0000-0000000000a1','Active','in_progress','fixed_project','build_and_handoff'),
  ('31000000-0000-0000-0000-0000000000b2','31000000-0000-0000-0000-0000000000a1','Early','submitted','fixed_project','build_and_handoff');

-- ---- hold ----
select lives_ok($$ select fn_hold_project('31000000-0000-0000-0000-0000000000b1','31000000-0000-0000-0000-000000000001','client','waiting for logo') $$,
  'an in-progress project can be put on hold');
select is((select status::text from projects where id = '31000000-0000-0000-0000-0000000000b1'), 'on_hold', 'status is on_hold');
select is((select waiting_on from projects where id = '31000000-0000-0000-0000-0000000000b1'), 'client', 'waiting_on is recorded (this was impossible before 0046)');
select is((select resume_state::text from projects where id = '31000000-0000-0000-0000-0000000000b1'), 'in_progress', 'resume_state remembers where to return to');
select is((select reason from project_status_history where project_id = '31000000-0000-0000-0000-0000000000b1' and to_status = 'on_hold'), 'waiting for logo', 'the reason is in the status history');
select throws_ok($$ select fn_hold_project('31000000-0000-0000-0000-0000000000b2','31000000-0000-0000-0000-000000000001','client') $$, '23514', null,
  'a project in a state with no hold edge is refused by the existing transition rules (no bypass)');
select throws_ok($$ select fn_hold_project('31000000-0000-0000-0000-0000000000b1','31000000-0000-0000-0000-000000000001','nobody') $$, '22023', null,
  'an invalid waiting_on is rejected');

-- ---- listing ----
select is((select count(*)::int from fn_list_on_hold_projects()), 1, 'the held project is listed');
select is((select ladder_stage from fn_list_on_hold_projects()), 0::smallint, 'a new hold starts at rung 0');

-- ---- ladder: compare-and-set ----
select is(fn_advance_hold_ladder('31000000-0000-0000-0000-0000000000b1', (select hold_started_at from fn_list_on_hold_projects()), 0::smallint, 1::smallint), true, '0 -> 1 succeeds');
select is(fn_advance_hold_ladder('31000000-0000-0000-0000-0000000000b1', (select hold_started_at from fn_list_on_hold_projects()), 0::smallint, 1::smallint), false, 'the same move twice: the second caller loses (no double reminder)');
select is((select ladder_stage from fn_list_on_hold_projects()), 1::smallint, 'the listing shows rung 1');
select throws_ok($$ select fn_advance_hold_ladder('31000000-0000-0000-0000-0000000000b1', now(), 2::smallint, 1::smallint) $$, '22023', null, 'the ladder cannot move backwards');

-- ---- resume, then a SECOND hold starts again at rung 0 ----
select is(fn_resume_project('31000000-0000-0000-0000-0000000000b1','31000000-0000-0000-0000-000000000001'), 'in_progress'::project_status, 'resume returns the state it went back to');
select is((select waiting_on from projects where id = '31000000-0000-0000-0000-0000000000b1'), null, 'waiting_on is cleared on resume');
-- Inside one test transaction now() never changes, so make the FIRST hold genuinely older, as it would be in real life.
update project_status_history set created_at = now() - interval '1 day' where project_id = '31000000-0000-0000-0000-0000000000b1' and to_status = 'on_hold';
update projects set hold_ladder_for = now() - interval '1 day' where id = '31000000-0000-0000-0000-0000000000b1';
select fn_hold_project('31000000-0000-0000-0000-0000000000b1','31000000-0000-0000-0000-000000000001','team');
select is((select ladder_stage from fn_list_on_hold_projects()), 0::smallint, 'a second hold of the same project starts again at rung 0, not where the first one stopped');

-- ---- privileges ----
set local role authenticated;
select throws_ok($$ select fn_hold_project('31000000-0000-0000-0000-0000000000b1','31000000-0000-0000-0000-000000000001','client') $$, '42501', null, 'a logged-in user cannot call fn_hold_project directly');
select throws_ok($$ select * from fn_list_on_hold_projects() $$, '42501', null, 'nor read the hold list');
reset role;

select * from finish();
rollback;
