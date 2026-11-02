-- pgTAP: disputes — open from a project, resolve atomically, never strand a milestone (Phase 12, migration 0052).
begin;
select plan(26);

insert into auth.users (id, email) values
  ('36000000-0000-0000-0000-000000000001','client@c'), ('36000000-0000-0000-0000-000000000002','founder@d'),
  ('36000000-0000-0000-0000-000000000003','eng@d'),    ('36000000-0000-0000-0000-000000000004','stranger@x');
insert into system_owners (user_id, bootstrap) values ('36000000-0000-0000-0000-000000000002', true);
insert into user_roles (user_id, role_id) select '36000000-0000-0000-0000-000000000003', id from roles where key = 'engineer';
insert into organizations (id, name, kind) values ('36000000-0000-0000-0000-0000000000a1','Acme','client');
insert into organization_members (organization_id, user_id, org_role) values ('36000000-0000-0000-0000-0000000000a1','36000000-0000-0000-0000-000000000001','org_admin');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('36000000-0000-0000-0000-0000000000b1','36000000-0000-0000-0000-0000000000a1','P1','in_progress','fixed_project','build_and_handoff'),
  ('36000000-0000-0000-0000-0000000000b2','36000000-0000-0000-0000-0000000000a1','P2','in_progress','fixed_project','build_and_handoff'),
  ('36000000-0000-0000-0000-0000000000b3','36000000-0000-0000-0000-0000000000a1','P3','submitted','fixed_project','build_and_handoff'),
  ('36000000-0000-0000-0000-0000000000b4','36000000-0000-0000-0000-0000000000a1','P4','in_progress','fixed_project','build_and_handoff');
insert into milestones (id, project_id, title, amount, sequence, status) values
  ('36000000-0000-0000-0000-0000000000c1','36000000-0000-0000-0000-0000000000b1','M1',100,1,'pending'),
  ('36000000-0000-0000-0000-0000000000c2','36000000-0000-0000-0000-0000000000b4','M2',100,1,'pending');

-- ---------- opening a dispute from the project ----------
select throws_ok($$ select fn_open_dispute('36000000-0000-0000-0000-0000000000b2','36000000-0000-0000-0000-000000000004','late') $$, '42501', null, 'a stranger cannot open a dispute on someone else''s project');
select throws_ok($$ select fn_open_dispute('36000000-0000-0000-0000-0000000000b2','36000000-0000-0000-0000-000000000001','   ') $$, '22023', null, 'a reason is required');
select throws_ok($$ select fn_open_dispute('36000000-0000-0000-0000-0000000000b3','36000000-0000-0000-0000-000000000001','too early') $$, '23514', null, 'the state machine refuses a dispute where none is possible (project only submitted)');
select is((select count(*)::int from disputes where project_id = '36000000-0000-0000-0000-0000000000b3'), 0, 'and the refused call left no dispute row behind (atomic)');

select lives_ok($$ select fn_open_dispute('36000000-0000-0000-0000-0000000000b2','36000000-0000-0000-0000-000000000001','Work not as agreed','details') $$, 'a client member opens a project-level dispute');
select is((select status::text from projects where id = '36000000-0000-0000-0000-0000000000b2'), 'disputed', 'the project is now DISPUTED');
select is((select resume_state::text from projects where id = '36000000-0000-0000-0000-0000000000b2'), 'in_progress', 'remembering where it will resume');
select throws_ok($$ select fn_open_dispute('36000000-0000-0000-0000-0000000000b2','36000000-0000-0000-0000-000000000001','again') $$, '23505', null, 'a second dispute on a project that already has an open one is refused');

-- ---------- resolving ----------
select throws_ok($$ select fn_resolve_dispute((select id from disputes where project_id='36000000-0000-0000-0000-0000000000b2'),'36000000-0000-0000-0000-000000000003','ok') $$, '42501', null, 'a non-founder team member (engineer) cannot resolve');
select throws_ok($$ select fn_resolve_dispute((select id from disputes where project_id='36000000-0000-0000-0000-0000000000b2'),'36000000-0000-0000-0000-000000000001','ok') $$, '42501', null, 'the client cannot resolve their own dispute');
select throws_ok($$ select fn_resolve_dispute((select id from disputes where project_id='36000000-0000-0000-0000-0000000000b2'),'36000000-0000-0000-0000-000000000002','  ') $$, '22023', null, 'a resolution text is required');
select throws_ok($$ select fn_resolve_dispute((select id from disputes where project_id='36000000-0000-0000-0000-0000000000b2'),'36000000-0000-0000-0000-000000000002','ok','nonsense') $$, '22023', null, 'the outcome must be a known value');
select is((select status from disputes where project_id='36000000-0000-0000-0000-0000000000b2'), 'open', 'every refusal left the dispute open');

select lives_ok($$ select fn_resolve_dispute((select id from disputes where project_id='36000000-0000-0000-0000-0000000000b2'),'36000000-0000-0000-0000-000000000002','Agreed a corrected scope') $$, 'the founder resolves a project-level dispute');
select is((select status::text from projects where id = '36000000-0000-0000-0000-0000000000b2'), 'in_progress', 'the project resumes where it was');
select is((select status || ':' || resolution from disputes where project_id='36000000-0000-0000-0000-0000000000b2'), 'resolved:Agreed a corrected scope', 'and the resolution is recorded');
select throws_ok($$ select fn_resolve_dispute((select id from disputes where project_id='36000000-0000-0000-0000-0000000000b2'),'36000000-0000-0000-0000-000000000002','again') $$, '23505', null, 'resolving twice is refused');
select is((select count(*)::int from refunds), 0, 'resolution never creates a refund (Invariant 14)');

-- ---------- milestone dispute -> back to review ----------
select fn_deliver_milestone('36000000-0000-0000-0000-0000000000c1','36000000-0000-0000-0000-000000000003');
select fn_respond_to_milestone('36000000-0000-0000-0000-0000000000c1','36000000-0000-0000-0000-000000000001','dispute','not right');
select is((select status::text from projects where id='36000000-0000-0000-0000-0000000000b1') || '/' || (select status from milestones where id='36000000-0000-0000-0000-0000000000c1'), 'disputed/disputed', 'a disputed milestone freezes the project');
select fn_resolve_dispute((select id from disputes where project_id='36000000-0000-0000-0000-0000000000b1'),'36000000-0000-0000-0000-000000000002','Work is fine, client to re-review');
select is((select status::text from projects where id='36000000-0000-0000-0000-0000000000b1') || '/' || (select status || ':' || client_response from milestones where id='36000000-0000-0000-0000-0000000000c1'), 'milestone_review/milestone_review:pending', 'back_to_review: the milestone is reviewable again (it used to stay disputed forever)');
select ok((select first_review_deadline > now() + interval '6 days' from milestones where id='36000000-0000-0000-0000-0000000000c1'), 'with a fresh review deadline');
select is((select escalation_status || ':' || reminders_sent from milestones where id='36000000-0000-0000-0000-0000000000c1'), 'none:0', 'and a clean reminder state');

-- the client can now actually act on it
select lives_ok($$ select fn_respond_to_milestone('36000000-0000-0000-0000-0000000000c1','36000000-0000-0000-0000-000000000001','approve') $$, 'the client can approve the milestone after the dispute (it was impossible before)');

-- ---------- milestone dispute -> rework ----------
select fn_deliver_milestone('36000000-0000-0000-0000-0000000000c2','36000000-0000-0000-0000-000000000003');
select fn_respond_to_milestone('36000000-0000-0000-0000-0000000000c2','36000000-0000-0000-0000-000000000001','dispute','broken');
select fn_resolve_dispute((select id from disputes where project_id='36000000-0000-0000-0000-0000000000b4'),'36000000-0000-0000-0000-000000000002','Team will rework','rework');
select is((select status::text from projects where id='36000000-0000-0000-0000-0000000000b4') || '/' || (select status from milestones where id='36000000-0000-0000-0000-0000000000c2'), 'in_progress/revision_requested', 'rework: the milestone reopens as a revision and the team is back in progress');
select is((select count(*)::int from revision_requests where milestone_id='36000000-0000-0000-0000-0000000000c2'), 1, 'with the resolution recorded as the revision request');

-- ---------- privileges ----------
set local role authenticated;
select throws_ok($$ select fn_open_dispute('36000000-0000-0000-0000-0000000000b1','36000000-0000-0000-0000-000000000001','x') $$, '42501', null, 'a logged-in user cannot call the function directly');
reset role;

select * from finish();
rollback;
