-- Promotes the throwaway walkthrough
-- (scripts/local-postgres-only/phase4_e2e_walkthrough.sql) used to find and
-- verify the three migration-0033 fixes into permanent regression coverage,
-- matching this repo's own convention (PHASE_8_SECURITY_RECONCILIATION.md
-- §1: a manually-confirmed behavior gets promoted to a real pgTAP file
-- rather than left as a one-off check). Covers, in one continuous walk with
-- two milestones (so "the *next* milestone's invoice unlocks" is actually
-- exercised, not just "the first one appears"):
--   1. fn_respond_to_quote's new reconciliation guard (02_DATABASE_SPEC.md
--      §7 / 08_PAYMENT_COMMERCIAL_SPEC.md §3)
--   2. invoices.status actually reaching 'paid' (fn_recompute_invoice_status)
--   3. milestone 1's invoice unlocking on deposit verification, and
--      milestone 2's unlocking on milestone 1's approval
--   4. the full APPROVED -> COMPLETED chain (DALOLX_IMPLEMENTATION_BLUEPRINT.md
--      Checkpoint E / Phase 4's own DoD), both the "still owes money, stays
--      at MILESTONE_APPROVED" case and the eventual COMPLETED
-- The double-verify idempotency guard and the over-allocation CHECK trigger
-- already have dedicated, passing coverage in 04_payments.sql — not
-- duplicated here.
begin;
select plan(21);

insert into auth.users (id, email) values
  ('c0000000-0000-0000-0000-000000000001','pm3@test'),
  ('c0000000-0000-0000-0000-000000000002','client3@test');
-- Phase 10 (migration 0042): the verifier/approver must actually hold the payment permissions; the fixture used to
-- name an engineer-with-no-role here, which only worked because nothing checked.
select fn_grant_owner('c0000000-0000-0000-0000-000000000001', null);
insert into user_roles (user_id, role_id, approved_by) select 'c0000000-0000-0000-0000-000000000001', id, 'c0000000-0000-0000-0000-000000000001' from roles where key = 'founder' on conflict (user_id, role_id) do nothing;
insert into organizations (id, name, kind) values ('c0000000-0000-0000-0000-0000000000a1','O3','client');
-- Phase 10 (migration 0039): the deciding actor must be a member of the project's CLIENT org — the fixture now says so.
insert into organization_members (organization_id, user_id, org_role) values ('c0000000-0000-0000-0000-0000000000a1', 'c0000000-0000-0000-0000-000000000002', 'org_admin');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model)
  values ('c0000000-0000-0000-0000-0000000000b1','c0000000-0000-0000-0000-0000000000a1','P3','under_review','fixed_project','build_and_handoff');
insert into quotes (id, project_id) values ('c0000000-0000-0000-0000-0000000000c1','c0000000-0000-0000-0000-0000000000b1');
-- 2000 total, 50% deposit (1000) + milestone 1 (500) + milestone 2 (500) = 2000.
insert into quote_versions (id, quote_id, version_number, subtotal, total, currency, deposit_percent, created_by)
  values ('c0000000-0000-0000-0000-00000000c011','c0000000-0000-0000-0000-0000000000c1', 1, 2000, 2000, 'USD', 50, 'c0000000-0000-0000-0000-000000000001');
insert into milestones (id, project_id, title, amount, sequence) values
  ('c0000000-0000-0000-0000-0000000000f1','c0000000-0000-0000-0000-0000000000b1','Milestone 1', 500, 1),
  ('c0000000-0000-0000-0000-0000000000f2','c0000000-0000-0000-0000-0000000000b1','Milestone 2', 500, 2);

select lives_ok(
  $$ select fn_send_quote('c0000000-0000-0000-0000-00000000c011', 'c0000000-0000-0000-0000-000000000001') $$,
  'sending the quote succeeds'
);

-- 1. Reconciliation guard: 500 + 500 + deposit(1000) = 2000 is correct, but
-- deliberately break it first to prove the guard actually fires.
update milestones set amount = 1 where id = 'c0000000-0000-0000-0000-0000000000f2';
select throws_like(
  $$ select fn_respond_to_quote('c0000000-0000-0000-0000-00000000c011', 'c0000000-0000-0000-0000-000000000002', 'accept') $$,
  '%do not reconcile%',
  'accepting a quote whose milestones + deposit do not reconcile against the total is refused'
);
update milestones set amount = 500 where id = 'c0000000-0000-0000-0000-0000000000f2';

select lives_ok(
  $$ select fn_respond_to_quote('c0000000-0000-0000-0000-00000000c011', 'c0000000-0000-0000-0000-000000000002', 'accept') $$,
  'accepting the (now-reconciled) quote succeeds'
);
select is(
  (select status::text from projects where id = 'c0000000-0000-0000-0000-0000000000b1'),
  'deposit_pending', 'accept cascades to DEPOSIT_PENDING'
);
select is(
  (select count(*)::int from invoices where project_id = 'c0000000-0000-0000-0000-0000000000b1'),
  1, 'only the deposit invoice exists before any payment — milestone invoices are not pre-created'
);

-- 2 & 3. Verify the deposit: invoice recompute + in_progress + milestone 1 unlock.
insert into payments (id, organization_id, amount, currency, method, status, submitted_by)
  values ('c0000000-0000-0000-0000-0000000000e1','c0000000-0000-0000-0000-0000000000a1', 1000, 'USD', 'usdt_trc20', 'submitted', 'c0000000-0000-0000-0000-000000000002');
insert into payment_allocations (payment_id, invoice_id, amount)
  select 'c0000000-0000-0000-0000-0000000000e1', id, 1000 from invoices where project_id = 'c0000000-0000-0000-0000-0000000000b1';
select lives_ok(
  $$ select fn_verify_payment('c0000000-0000-0000-0000-0000000000e1', 'c0000000-0000-0000-0000-000000000001') $$,
  'verifying the deposit payment succeeds'
);
select is(
  (select status::text from projects where id = 'c0000000-0000-0000-0000-0000000000b1'),
  'in_progress', 'a fully-allocated verified deposit auto-transitions DEPOSIT_PENDING -> IN_PROGRESS'
);
select is(
  (select status::text from invoices where project_id = 'c0000000-0000-0000-0000-0000000000b1' and milestone_id is null),
  'paid', 'the deposit invoice itself reaches paid once its full amount is verified-allocated'
);
select is(
  (select count(*)::int from invoices where milestone_id = 'c0000000-0000-0000-0000-0000000000f1'),
  1, 'milestone 1''s invoice is created (unlocked) the moment work starts'
);
select is(
  (select status::text from invoices where milestone_id = 'c0000000-0000-0000-0000-0000000000f1'),
  'issued', 'milestone 1''s freshly-unlocked invoice starts unpaid'
);
select is(
  (select count(*)::int from invoices where milestone_id = 'c0000000-0000-0000-0000-0000000000f2'),
  0, 'milestone 2''s invoice does not exist yet — it is not next in line until milestone 1 is approved'
);

-- Deliver + approve milestone 1 (invoice still unpaid) -> next milestone unlocks,
-- but COMPLETED is out of reach (2 unapproved/unpaid obligations remain regardless).
select lives_ok(
  $$ select fn_deliver_milestone('c0000000-0000-0000-0000-0000000000f1', 'c0000000-0000-0000-0000-000000000001') $$,
  'delivering milestone 1 succeeds'
);
select lives_ok(
  $$ select fn_respond_to_milestone('c0000000-0000-0000-0000-0000000000f1', 'c0000000-0000-0000-0000-000000000002', 'approve') $$,
  'approving milestone 1 succeeds even though its own invoice is still unpaid'
);
select is(
  (select count(*)::int from invoices where milestone_id = 'c0000000-0000-0000-0000-0000000000f2'),
  1, '3. approving milestone 1 unlocks milestone 2''s invoice (the *next* milestone, per 05''s MILESTONE_APPROVED row)'
);
select is(
  (select status::text from projects where id = 'c0000000-0000-0000-0000-0000000000b1'),
  'in_progress', 'more milestones remain, so the project resumes IN_PROGRESS rather than reaching MILESTONE_APPROVED'
);

-- Now pay milestone 1's invoice, deliver + approve milestone 2 while ITS
-- invoice is still unpaid: every milestone is approved but money is still
-- owed, so COMPLETED must stay out of reach (not merely "approved = done").
insert into payments (id, organization_id, amount, currency, method, status, submitted_by)
  values ('c0000000-0000-0000-0000-0000000000e2','c0000000-0000-0000-0000-0000000000a1', 500, 'USD', 'telebirr', 'submitted', 'c0000000-0000-0000-0000-000000000002');
insert into payment_allocations (payment_id, invoice_id, amount)
  select 'c0000000-0000-0000-0000-0000000000e2', id, 500 from invoices where milestone_id = 'c0000000-0000-0000-0000-0000000000f1';
select fn_verify_payment('c0000000-0000-0000-0000-0000000000e2', 'c0000000-0000-0000-0000-000000000001');
select is(
  (select status::text from invoices where milestone_id = 'c0000000-0000-0000-0000-0000000000f1'),
  'paid', 'milestone 1''s invoice reaches paid once verified-allocated in full'
);

select fn_deliver_milestone('c0000000-0000-0000-0000-0000000000f2', 'c0000000-0000-0000-0000-000000000001');
select lives_ok(
  $$ select fn_respond_to_milestone('c0000000-0000-0000-0000-0000000000f2', 'c0000000-0000-0000-0000-000000000002', 'approve') $$,
  'approving the final milestone succeeds even with its own invoice still unpaid'
);
select is(
  (select status::text from projects where id = 'c0000000-0000-0000-0000-0000000000b1'),
  'milestone_approved',
  '4. every milestone is approved but milestone 2''s invoice is still unpaid -- COMPLETED correctly stays out of reach (Invariant 6)'
);

-- Pay the last outstanding invoice: now COMPLETED is reachable purely because
-- every invoice is paid, same as the real API surface would drive it.
insert into payments (id, organization_id, amount, currency, method, status, submitted_by)
  values ('c0000000-0000-0000-0000-0000000000e3','c0000000-0000-0000-0000-0000000000a1', 500, 'USD', 'payoneer', 'submitted', 'c0000000-0000-0000-0000-000000000002');
insert into payment_allocations (payment_id, invoice_id, amount)
  select 'c0000000-0000-0000-0000-0000000000e3', id, 500 from invoices where milestone_id = 'c0000000-0000-0000-0000-0000000000f2';
select fn_verify_payment('c0000000-0000-0000-0000-0000000000e3', 'c0000000-0000-0000-0000-000000000001');
select lives_ok(
  $$ select fn_transition_project_status('c0000000-0000-0000-0000-0000000000b1', 'completed', 'c0000000-0000-0000-0000-000000000001', 'all invoices settled') $$,
  'MILESTONE_APPROVED -> COMPLETED succeeds once every invoice is paid'
);
select is(
  (select status::text from projects where id = 'c0000000-0000-0000-0000-0000000000b1'),
  'completed', 'Checkpoint E: APPROVED all the way through to COMPLETED, purely through the API-equivalent functions'
);

-- payments.method / payment_proofs.method: the real enum, not the old
-- bank_transfer/mobile_money/other placeholders (migration 0033 §1).
select throws_like(
  $$ insert into payments (organization_id, amount, currency, method, status, submitted_by)
     values ('c0000000-0000-0000-0000-0000000000a1', 10, 'USD', 'bank_transfer', 'submitted', 'c0000000-0000-0000-0000-000000000002') $$,
  '%payments_method_check%',
  'the old placeholder payment method values are no longer accepted by the DB'
);

select * from finish();
rollback;
