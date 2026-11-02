begin;
select plan(11);

insert into auth.users (id, email) values ('90000000-0000-0000-0000-000000000001','pm@test');
insert into organizations (id, name, kind) values ('90000000-0000-0000-0000-0000000000a1','O','client');
-- Phase 10 (migration 0039): the deciding actor must be a member of the project's CLIENT org — the fixture now says so.
insert into organization_members (organization_id, user_id, org_role) values ('90000000-0000-0000-0000-0000000000a1', '90000000-0000-0000-0000-000000000001', 'org_admin');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model)
  values ('90000000-0000-0000-0000-0000000000b1','90000000-0000-0000-0000-0000000000a1','P','under_review','fixed_project','build_and_handoff');
insert into quotes (id, project_id) values ('90000000-0000-0000-0000-0000000000c1','90000000-0000-0000-0000-0000000000b1');
insert into quote_versions (id, quote_id, version_number, subtotal, total, currency, deposit_percent, created_by)
  values ('90000000-0000-0000-0000-000000000c11','90000000-0000-0000-0000-0000000000c1', 1, 1000, 1000, 'USD', 50, '90000000-0000-0000-0000-000000000001');
-- Migration 0033: fn_respond_to_quote now refuses acceptance unless
-- sum(milestones.amount) + deposit_amount reconciles against the total —
-- 500 deposit (50% of 1000) + this 500 milestone = 1000.
insert into milestones (id, project_id, title, amount, sequence)
  values ('90000000-0000-0000-0000-0000000000f1','90000000-0000-0000-0000-0000000000b1','Delivery', 500, 1);

select lives_ok(
  $$ select fn_send_quote('90000000-0000-0000-0000-000000000c11', '90000000-0000-0000-0000-000000000001') $$,
  'sending a quote from UNDER_REVIEW succeeds'
);
select is(
  (select status::text from projects where id = '90000000-0000-0000-0000-0000000000b1'),
  'awaiting_approval',
  'sending a quote moves the project through QUOTE_SENT to AWAITING_APPROVAL'
);
select isnt(
  (select sent_at from quote_versions where id = '90000000-0000-0000-0000-000000000c11'), null,
  'sent_at is set'
);

-- Cannot send twice from the wrong status
select throws_like(
  $$ select fn_send_quote('90000000-0000-0000-0000-000000000c11', '90000000-0000-0000-0000-000000000001') $$,
  '%cannot send a quote%',
  'sending a quote from AWAITING_APPROVAL (already sent) is rejected'
);

-- Accept
select lives_ok(
  $$ select fn_respond_to_quote('90000000-0000-0000-0000-000000000c11', '90000000-0000-0000-0000-000000000001', 'accept') $$,
  'accepting the quote succeeds'
);
select is(
  (select status::text from projects where id = '90000000-0000-0000-0000-0000000000b1'),
  'deposit_pending',
  'accepting cascades APPROVED -> DEPOSIT_PENDING automatically, in one action'
);
select is(
  (select amount from invoices where project_id = '90000000-0000-0000-0000-0000000000b1'),
  500.00,
  'the deposit invoice is exactly total * deposit_percent (1000 * 50%)'
);

-- 12_TESTING_ACCEPTANCE_SPEC.md §2.2 (Invariant 9): re-accepting an
-- already-accepted quote is an idempotent no-op, not an error. (Migration
-- 0032 fixed this — it previously raised here, which is what this same
-- assertion block used to test for before being corrected to match the
-- actual acceptance spec rather than the pre-fix behavior.)
select lives_ok(
  $$ select fn_respond_to_quote('90000000-0000-0000-0000-000000000c11', '90000000-0000-0000-0000-000000000001', 'accept') $$,
  're-accepting an already-accepted quote version is an idempotent no-op'
);
select is(
  (select count(*)::int from invoices where project_id = '90000000-0000-0000-0000-0000000000b1'),
  1,
  'the idempotent re-accept does not create a second deposit invoice'
);

-- Contract accept: stale hash/version rejected
insert into contracts (id, project_id) values ('90000000-0000-0000-0000-0000000000d1','90000000-0000-0000-0000-0000000000b1');
insert into contract_versions (id, contract_id, version_number, document_hash, state)
  values ('90000000-0000-0000-0000-000000000d11','90000000-0000-0000-0000-0000000000d1', 1, 'realhash', 'sent');
select throws_like(
  $$ select fn_accept_contract('90000000-0000-0000-0000-000000000d11', '90000000-0000-0000-0000-000000000001', 1, 'stalehash') $$,
  '%stale contract view%',
  'accepting a contract with a mismatched hash (stale client view) is rejected'
);
select lives_ok(
  $$ select fn_accept_contract('90000000-0000-0000-0000-000000000d11', '90000000-0000-0000-0000-000000000001', 1, 'realhash') $$,
  'accepting with the correct current version+hash succeeds'
);

select * from finish();
rollback;
