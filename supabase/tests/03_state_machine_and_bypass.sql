-- pgTAP test: illegal transitions rejected, deposit gating, legitimate
-- transitions succeed, direct-write bypass on projects.status is blocked
-- (Blocker 1), and project_status_transitions cannot be tampered with
-- (Blocker 2). This file is the direct regression test for the most
-- important finding in the reconciliation audit.
begin;
select plan(9);

insert into auth.users (id, email) values ('30000000-0000-0000-0000-000000000001','founder@test');
-- Phase 10 (migration 0042): the verifier/approver must actually hold the payment permissions; the fixture used to
-- name an engineer-with-no-role here, which only worked because nothing checked.
select fn_grant_owner('30000000-0000-0000-0000-000000000001', null);
insert into user_roles (user_id, role_id, approved_by) select '30000000-0000-0000-0000-000000000001', id, '30000000-0000-0000-0000-000000000001' from roles where key = 'founder' on conflict (user_id, role_id) do nothing;
insert into organizations (id, name, kind) values ('30000000-0000-0000-0000-0000000000a1','Org','client');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model)
  values ('30000000-0000-0000-0000-0000000000c1','30000000-0000-0000-0000-0000000000a1','P','submitted','fixed_project','build_and_handoff');

-- Illegal transition rejected (submitted -> completed is not a listed edge)
select throws_like(
  $$ select fn_transition_project_status('30000000-0000-0000-0000-0000000000c1'::uuid, 'completed', '30000000-0000-0000-0000-000000000001', 'illegal') $$,
  '%invalid transition%',
  'illegal project transition is rejected by the state-machine function'
);

-- Deposit gating: force into deposit_pending with no verified payment, confirm the auto-gate rejects
update projects set status = 'deposit_pending' where id = '30000000-0000-0000-0000-0000000000c1';
insert into invoices (id, project_id, amount, currency, status)
  values ('30000000-0000-0000-0000-0000000000d1','30000000-0000-0000-0000-0000000000c1', 1000, 'USD', 'issued');
select throws_like(
  $$ select fn_transition_project_status('30000000-0000-0000-0000-0000000000c1'::uuid, 'in_progress', '30000000-0000-0000-0000-000000000001', 'no payment yet') $$,
  '%deposit not fully verified%',
  'DEPOSIT_PENDING -> IN_PROGRESS is refused without a verified payment (Invariant 5)'
);

-- Legitimate transition succeeds once a verified payment fully covers the deposit
insert into organization_members (organization_id, user_id, org_role)
  values ('30000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-000000000001', 'org_admin');
insert into payments (id, organization_id, amount, currency, method, status, submitted_by)
  values ('30000000-0000-0000-0000-0000000000e1','30000000-0000-0000-0000-0000000000a1', 1000, 'USD', 'cbe', 'submitted', '30000000-0000-0000-0000-000000000001');
insert into payment_allocations (payment_id, invoice_id, amount)
  values ('30000000-0000-0000-0000-0000000000e1','30000000-0000-0000-0000-0000000000d1', 1000);
select lives_ok(
  $$ select fn_verify_payment('30000000-0000-0000-0000-0000000000e1'::uuid, '30000000-0000-0000-0000-000000000001') $$,
  'fn_verify_payment succeeds and auto-transitions the gated project'
);
select is(
  (select status::text from projects where id = '30000000-0000-0000-0000-0000000000c1'),
  'in_progress',
  'project auto-transitioned to IN_PROGRESS once the deposit was verified'
);

-- THE regression test: direct write bypass on projects.status must now fail
set session authorization authenticated;
select set_config('app.current_user_id', '30000000-0000-0000-0000-000000000001', false);
select throws_like(
  $$ update projects set status = 'completed' where id = '30000000-0000-0000-0000-0000000000c1' $$,
  '%permission denied%',
  'BLOCKER 1 REGRESSION: direct UPDATE of projects.status by a team-role session is rejected'
);
-- Safe metadata columns remain directly editable
select lives_ok(
  $$ update projects set title = 'Renamed' where id = '30000000-0000-0000-0000-0000000000c1' $$,
  'safe column (title) remains directly editable for a team-role session'
);
reset session authorization;
select is(
  (select status::text from projects where id = '30000000-0000-0000-0000-0000000000c1'),
  'in_progress',
  'project status is unchanged after the rejected bypass attempt'
);

-- transition-table tampering (Blocker 2)
set session authorization authenticated;
select set_config('app.current_user_id', '30000000-0000-0000-0000-000000000001', false);
select throws_like(
  $$ insert into project_status_transitions (from_status, to_status) values ('submitted','completed') $$,
  '%permission denied%',
  'BLOCKER 2 REGRESSION: a team-role session cannot insert a bogus transition edge'
);
select lives_ok(
  $$ select count(*) from project_status_transitions $$,
  'the transition table remains readable (needed by client-side UI affordance logic)'
);
reset session authorization;

select * from finish();
rollback;
