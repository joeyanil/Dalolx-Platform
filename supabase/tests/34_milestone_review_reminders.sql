-- pgTAP: milestone review reminder/escalation bookkeeping (Phase 12, migration 0050; Master Spec §5.4).
begin;
select plan(16);

insert into auth.users (id, email) values ('34000000-0000-0000-0000-000000000001','pm@test');
insert into organizations (id, name, kind) values ('34000000-0000-0000-0000-0000000000a1','O','client');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model)
  values ('34000000-0000-0000-0000-0000000000b1','34000000-0000-0000-0000-0000000000a1','Site','in_progress','fixed_project','build_and_handoff');
insert into milestones (id, project_id, title, amount, sequence, status) values
  ('34000000-0000-0000-0000-0000000000c1','34000000-0000-0000-0000-0000000000b1','M1',100,1,'in_progress'),
  ('34000000-0000-0000-0000-0000000000c2','34000000-0000-0000-0000-0000000000b1','M2',100,2,'pending');

select is((select value from system_settings where key = 'milestone_review_reminder_lead_days'), '2'::jsonb, 'the reminder lead (2 days) is seeded');
select is((select count(*)::int from fn_list_milestones_awaiting_review()), 0, 'nothing awaits review before delivery');

select fn_deliver_milestone('34000000-0000-0000-0000-0000000000c1','34000000-0000-0000-0000-000000000001');
select is((select count(*)::int from fn_list_milestones_awaiting_review()), 1, 'a delivered milestone awaits review');
select is((select escalation_status from fn_list_milestones_awaiting_review()), 'none', 'and starts with no escalation');
select is((select (first_review_deadline::date - current_date) from fn_list_milestones_awaiting_review()), 7, 'with the 7-day deadline');

-- compare-and-set
select is(fn_advance_milestone_escalation('34000000-0000-0000-0000-0000000000c1','none','reminded'), true, 'none -> reminded succeeds');
select is(fn_advance_milestone_escalation('34000000-0000-0000-0000-0000000000c1','none','reminded'), false, 'a second runner making the same move loses (no double reminder)');
select is((select reminders_sent from milestones where id = '34000000-0000-0000-0000-0000000000c1'), 1, 'the reminder is counted once');
select is(fn_advance_milestone_escalation('34000000-0000-0000-0000-0000000000c1','reminded','escalated_to_founder'), true, 'reminded -> escalated succeeds');
select is((select reminders_sent from milestones where id = '34000000-0000-0000-0000-0000000000c1'), 1, 'escalating does not count as another client reminder');
select throws_ok($$ select fn_advance_milestone_escalation('34000000-0000-0000-0000-0000000000c1','escalated_to_founder','none') $$, '22023', null, 'the ladder cannot move backwards');

-- the client responding stops the ladder
update milestones set status = 'approved', client_response = 'approved' where id = '34000000-0000-0000-0000-0000000000c1';
select is((select count(*)::int from fn_list_milestones_awaiting_review()), 0, 'once the client has responded the milestone is no longer listed');
update milestones set escalation_status = 'none' where id = '34000000-0000-0000-0000-0000000000c1';
select is(fn_advance_milestone_escalation('34000000-0000-0000-0000-0000000000c1','none','reminded'), false, 'a stale runner cannot remind/escalate a milestone the client already approved');

-- a NEW review round starts clean
update milestones set status = 'revision_requested', client_response = 'revision_requested', escalation_status = 'escalated_to_founder', reminders_sent = 1 where id = '34000000-0000-0000-0000-0000000000c1';
update projects set status = 'in_progress' where id = '34000000-0000-0000-0000-0000000000b1';
select fn_deliver_milestone('34000000-0000-0000-0000-0000000000c1','34000000-0000-0000-0000-000000000001');
select is((select escalation_status || ':' || reminders_sent || ':' || client_response from milestones where id = '34000000-0000-0000-0000-0000000000c1'), 'none:0:pending', 're-delivery resets the reminder state for the new review round');

-- privileges
set local role authenticated;
select throws_ok($$ select * from fn_list_milestones_awaiting_review() $$, '42501', null, 'a logged-in user cannot read the review queue');
select throws_ok($$ select fn_advance_milestone_escalation('34000000-0000-0000-0000-0000000000c1','none','reminded') $$, '42501', null, 'nor advance the ladder');
reset role;

select * from finish();
rollback;
