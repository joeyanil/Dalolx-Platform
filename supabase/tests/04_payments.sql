-- pgTAP test: payment verification, double-verify idempotency, payment
-- immutability, payments.status/verified_at/verified_by direct-write bypass
-- (Blocker 1), and the over-allocation guard added during this remediation.
begin;
select plan(8);

insert into auth.users (id, email) values ('40000000-0000-0000-0000-000000000001','founder@test');
-- Phase 10 (migration 0042): the verifier/approver must actually hold the payment permissions; the fixture used to
-- name an engineer-with-no-role here, which only worked because nothing checked.
select fn_grant_owner('40000000-0000-0000-0000-000000000001', null);
insert into user_roles (user_id, role_id, approved_by) select '40000000-0000-0000-0000-000000000001', id, '40000000-0000-0000-0000-000000000001' from roles where key = 'founder' on conflict (user_id, role_id) do nothing;
insert into organizations (id, name, kind) values ('40000000-0000-0000-0000-0000000000a1','Org','client');

insert into payments (id, organization_id, amount, currency, method, status, submitted_by)
  values ('40000000-0000-0000-0000-0000000000e1','40000000-0000-0000-0000-0000000000a1', 500, 'USD', 'cbe', 'submitted', '40000000-0000-0000-0000-000000000001');

select lives_ok(
  $$ select fn_verify_payment('40000000-0000-0000-0000-0000000000e1'::uuid, '40000000-0000-0000-0000-000000000001') $$,
  'fn_verify_payment succeeds on a submitted payment'
);
select is(
  (select status from payments where id = '40000000-0000-0000-0000-0000000000e1'),
  'verified',
  'payment status is verified after fn_verify_payment'
);

-- Double verification: idempotent, no error, stays verified
select lives_ok(
  $$ select fn_verify_payment('40000000-0000-0000-0000-0000000000e1'::uuid, '40000000-0000-0000-0000-000000000001') $$,
  'a second fn_verify_payment call on an already-verified payment is a safe no-op'
);

-- Immutability: direct UPDATE/DELETE post-verify still rejected by the trigger
select throws_like(
  $$ update payments set amount = 999 where id = '40000000-0000-0000-0000-0000000000e1' $$,
  '%immutable%',
  'a verified payment cannot be updated (trigger-level immutability, Invariant 4)'
);
select throws_like(
  $$ delete from payments where id = '40000000-0000-0000-0000-0000000000e1' $$,
  '%immutable%',
  'a verified payment cannot be deleted'
);

-- Blocker 1 regression: a NOT-yet-verified payment cannot be set to verified
-- via a direct write, bypassing fn_verify_payment
insert into payments (id, organization_id, amount, currency, method, status, submitted_by)
  values ('40000000-0000-0000-0000-0000000000e2','40000000-0000-0000-0000-0000000000a1', 300, 'USD', 'cbe', 'submitted', '40000000-0000-0000-0000-000000000001');
set session authorization authenticated;
select set_config('app.current_user_id', '40000000-0000-0000-0000-000000000001', false);
select throws_like(
  $$ update payments set status = 'verified', verified_at = now(), verified_by = '40000000-0000-0000-0000-000000000001' where id = '40000000-0000-0000-0000-0000000000e2' $$,
  '%permission denied%',
  'BLOCKER 1 REGRESSION: direct write of payments.status/verified_at/verified_by is rejected'
);
reset session authorization;

-- Over-allocation guard, added during this remediation: the sum of a
-- payment's allocations must never exceed that payment's own amount.
insert into projects (id, organization_id, title, status, commercial_model, delivery_model)
  values ('40000000-0000-0000-0000-0000000000c1','40000000-0000-0000-0000-0000000000a1','P','submitted','fixed_project','build_and_handoff');
insert into invoices (id, project_id, amount, currency, status)
  values ('40000000-0000-0000-0000-0000000000d1','40000000-0000-0000-0000-0000000000c1', 200, 'USD', 'issued');
select throws_like(
  $$ insert into payment_allocations (payment_id, invoice_id, amount) values ('40000000-0000-0000-0000-0000000000e2','40000000-0000-0000-0000-0000000000d1', 301) $$,
  '%would push payment%',
  'allocating more than a payment''s own amount is rejected'
);
select lives_ok(
  $$ insert into payment_allocations (payment_id, invoice_id, amount) values ('40000000-0000-0000-0000-0000000000e2','40000000-0000-0000-0000-0000000000d1', 200) $$,
  'allocating up to (not over) the payment amount succeeds'
);

select * from finish();
rollback;
