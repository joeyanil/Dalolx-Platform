-- pgTAP test: who may make the CLIENT's decisions (Phase 10, migration 0039, finding F-11).
-- 03_API_CONTRACTS.md: quotes/:id/respond, contracts/:id/accept and milestones/:id/* are
-- `client session | org member`. Their routes only prove the caller can SEE the row (RLS), which
-- every team member can for every project, and the functions used to trust p_actor_id entirely —
-- so any team member (or, via a bug elsewhere, any user) could accept a quote, approve a milestone
-- or accept a contract "as the client". Invariant 0: the 03_API_CONTRACTS rule must hold in the DB too;
-- Invariants 9/10 make the accepted terms immutable, which presupposes the right party accepted them.
-- These functions are service_role-only since 0038, so they are exercised directly here.
begin;
select plan(16);

insert into auth.users (id, email) values
  ('25000000-0000-0000-0000-000000000001', 'client-a@test'),
  ('25000000-0000-0000-0000-000000000002', 'client-b@test'),
  ('25000000-0000-0000-0000-000000000003', 'engineer@test');
insert into organizations (id, name, kind) values
  ('25000000-0000-0000-0000-0000000000a1', 'Org A', 'client'),
  ('25000000-0000-0000-0000-0000000000b1', 'Org B', 'client');
insert into organization_members (organization_id, user_id, org_role) values
  ('25000000-0000-0000-0000-0000000000a1', '25000000-0000-0000-0000-000000000001', 'org_admin'),
  ('25000000-0000-0000-0000-0000000000b1', '25000000-0000-0000-0000-000000000002', 'org_admin');
-- the engineer is TEAM, not a member of Org A: the exact actor the routes' RLS lookup lets through
insert into user_roles (user_id, role_id) select '25000000-0000-0000-0000-000000000003', id from roles where key = 'engineer';

insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('25000000-0000-0000-0000-0000000000c1', '25000000-0000-0000-0000-0000000000a1', 'P', 'under_review', 'fixed_project', 'build_and_handoff');
insert into quotes (id, project_id) values ('25000000-0000-0000-0000-0000000000d1', '25000000-0000-0000-0000-0000000000c1');
insert into quote_versions (id, quote_id, version_number, subtotal, total, currency, deposit_percent, created_by) values
  ('25000000-0000-0000-0000-000000000d11', '25000000-0000-0000-0000-0000000000d1', 1, 1000, 1000, 'USD', 50, '25000000-0000-0000-0000-000000000003');
insert into milestones (id, project_id, title, amount, sequence) values
  ('25000000-0000-0000-0000-0000000000f1', '25000000-0000-0000-0000-0000000000c1', 'M1', 500, 1);
insert into contracts (id, project_id) values ('25000000-0000-0000-0000-0000000000e1', '25000000-0000-0000-0000-0000000000c1');
insert into contract_versions (id, contract_id, version_number, document_hash, state) values
  ('25000000-0000-0000-0000-000000000e11', '25000000-0000-0000-0000-0000000000e1', 1, 'h1', 'sent');

select lives_ok($$ select fn_send_quote('25000000-0000-0000-0000-000000000d11', '25000000-0000-0000-0000-000000000003') $$,
  'setup: the team sends the quote');

-- ---- quote ----------------------------------------------------------------------------------
select throws_ok($$ select fn_respond_to_quote('25000000-0000-0000-0000-000000000d11', '25000000-0000-0000-0000-000000000003', 'accept') $$,
  '42501', null, 'a TEAM member (engineer) cannot accept the quote on the client''s behalf');
select throws_ok($$ select fn_respond_to_quote('25000000-0000-0000-0000-000000000d11', '25000000-0000-0000-0000-000000000002', 'accept') $$,
  '42501', null, 'a client of a DIFFERENT organization cannot accept it either');
select throws_ok($$ select fn_respond_to_quote('25000000-0000-0000-0000-000000000d11', '25000000-0000-0000-0000-0000000000ff', 'accept') $$,
  '42501', null, 'a user id that belongs to no organization at all is refused');
select is((select accepted_at from quote_versions where id = '25000000-0000-0000-0000-000000000d11'), null,
  'after those refusals the quote is still NOT accepted');
select lives_ok($$ select fn_respond_to_quote('25000000-0000-0000-0000-000000000d11', '25000000-0000-0000-0000-000000000001', 'accept') $$,
  'positive control: a member of the project''s client organization CAN accept');
select isnt((select accepted_at from quote_versions where id = '25000000-0000-0000-0000-000000000d11'), null, 'and the acceptance took effect');

-- ---- milestone ------------------------------------------------------------------------------
select throws_ok($$ select fn_respond_to_milestone('25000000-0000-0000-0000-0000000000f1', '25000000-0000-0000-0000-000000000003', 'approve') $$,
  '42501', null, 'a TEAM member cannot approve a milestone (e.g. their own delivery)');
select throws_ok($$ select fn_respond_to_milestone('25000000-0000-0000-0000-0000000000f1', '25000000-0000-0000-0000-000000000003', 'request_revision') $$,
  '42501', null, 'a TEAM member cannot request a revision as the client');
select throws_ok($$ select fn_respond_to_milestone('25000000-0000-0000-0000-0000000000f1', '25000000-0000-0000-0000-000000000002', 'dispute') $$,
  '42501', null, 'a client of another organization cannot dispute this project''s milestone');
select is((select count(*)::int from milestone_reviews where milestone_id = '25000000-0000-0000-0000-0000000000f1'), 0,
  'no review row was written by any refused attempt');
select is((select status::text from milestones where id = '25000000-0000-0000-0000-0000000000f1'), 'pending',
  'the milestone status is unchanged');

-- ---- contract -------------------------------------------------------------------------------
select throws_ok($$ select fn_accept_contract('25000000-0000-0000-0000-000000000e11', '25000000-0000-0000-0000-000000000003', 1, 'h1') $$,
  '42501', null, 'a TEAM member cannot accept the contract even with the exact version + hash');
select throws_ok($$ select fn_accept_contract('25000000-0000-0000-0000-000000000e11', '25000000-0000-0000-0000-000000000002', 1, 'h1') $$,
  '42501', null, 'a client of another organization cannot accept it');
select is((select state from contract_versions where id = '25000000-0000-0000-0000-000000000e11'), 'sent',
  'the contract is still unaccepted after those refusals (Invariant 10 untouched)');
select lives_ok($$ select fn_accept_contract('25000000-0000-0000-0000-000000000e11', '25000000-0000-0000-0000-000000000001', 1, 'h1') $$,
  'positive control: the client organization''s member CAN accept with the right version + hash');

select * from finish();
rollback;
