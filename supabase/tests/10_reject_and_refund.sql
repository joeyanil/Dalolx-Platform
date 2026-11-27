begin;
select plan(8);

insert into auth.users (id, email) values ('b0000000-0000-0000-0000-000000000001','founder@test');
-- Phase 10 (migration 0042): the verifier/approver must actually hold the payment permissions; the fixture used to
-- name an engineer-with-no-role here, which only worked because nothing checked.
select fn_grant_owner('b0000000-0000-0000-0000-000000000001', null);
insert into user_roles (user_id, role_id, approved_by) select 'b0000000-0000-0000-0000-000000000001', id, 'b0000000-0000-0000-0000-000000000001' from roles where key = 'founder' on conflict (user_id, role_id) do nothing;
insert into organizations (id, name, kind) values ('b0000000-0000-0000-0000-00000000b0a1','O','client');

insert into payments (id, organization_id, amount, currency, method, status, submitted_by)
  values ('b0000000-0000-0000-0000-00000000b0e1','b0000000-0000-0000-0000-00000000b0a1', 400, 'USD', 'cbe', 'submitted', 'b0000000-0000-0000-0000-000000000001');

select lives_ok(
  $$ select fn_reject_payment('b0000000-0000-0000-0000-00000000b0e1', 'b0000000-0000-0000-0000-000000000001', 'proof illegible') $$,
  'rejecting a submitted payment succeeds'
);
select is((select status from payments where id = 'b0000000-0000-0000-0000-00000000b0e1'), 'rejected', 'status is rejected');

-- Cannot reject twice
select throws_like(
  $$ select fn_reject_payment('b0000000-0000-0000-0000-00000000b0e1', 'b0000000-0000-0000-0000-000000000001', 'again') $$,
  '%only a submitted payment%',
  'rejecting an already-rejected payment is refused'
);

-- Refund flow
insert into payments (id, organization_id, amount, currency, method, status, submitted_by, verified_at, verified_by)
  values ('b0000000-0000-0000-0000-00000000b0e2','b0000000-0000-0000-0000-00000000b0a1', 1000, 'USD', 'cbe', 'verified', 'b0000000-0000-0000-0000-000000000001', now(), 'b0000000-0000-0000-0000-000000000001');

-- Cannot refund a non-verified payment
select throws_like(
  $$ select fn_issue_refund('b0000000-0000-0000-0000-00000000b0e1', 100, 'r', 'b0000000-0000-0000-0000-000000000001') $$,
  '%only a verified payment%',
  'refunding a non-verified payment is refused'
);

select lives_ok(
  $$ select fn_issue_refund('b0000000-0000-0000-0000-00000000b0e2', 400, 'partial refund', 'b0000000-0000-0000-0000-000000000001') $$,
  'a partial refund within the payment amount succeeds'
);

-- Over-refund guard (cumulative)
select throws_like(
  $$ select fn_issue_refund('b0000000-0000-0000-0000-00000000b0e2', 700, 'too much', 'b0000000-0000-0000-0000-000000000001') $$,
  '%would exceed the payment amount%',
  'a refund that would push cumulative refunds over the payment amount is rejected'
);

select lives_ok(
  $$ select fn_issue_refund('b0000000-0000-0000-0000-00000000b0e2', 600, 'remaining balance', 'b0000000-0000-0000-0000-000000000001') $$,
  'refunding exactly up to the remaining balance succeeds'
);

-- approved_by is never null at the schema level, independent of app code
select throws_like(
  $$ insert into refunds (payment_id, amount, reason, approved_by) values ('b0000000-0000-0000-0000-00000000b0e2', 1, 'r', null) $$,
  '%null value in column "approved_by"%',
  'a refund row can never have a null approved_by, at the schema level (Invariant 14)'
);

select * from finish();
rollback;
