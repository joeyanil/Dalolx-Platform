-- pgTAP test: payment_proofs evidence columns (Phase 8 continuation,
-- 0029_payment_proof_evidence.sql) — the columns 04_payments.sql never
-- exercised because they didn't exist until this migration.
begin;
select plan(8);

insert into auth.users (id, email) values
  ('14000000-0000-0000-0000-000000000001','client@test'),
  ('14000000-0000-0000-0000-000000000002','otherorg-client@test');
insert into organizations (id, name, kind) values
  ('14000000-0000-0000-0000-0000000000a1','Org F','client'),
  ('14000000-0000-0000-0000-0000000000a2','Org G','client');
insert into organization_members (organization_id, user_id, org_role) values
  ('14000000-0000-0000-0000-0000000000a1','14000000-0000-0000-0000-000000000001','org_admin'),
  ('14000000-0000-0000-0000-0000000000a2','14000000-0000-0000-0000-000000000002','org_admin');

insert into payments (id, organization_id, amount, currency, method, status, submitted_by)
  values ('14000000-0000-0000-0000-0000000000e1','14000000-0000-0000-0000-0000000000a1', 500, 'USD', 'cbe', 'submitted', '14000000-0000-0000-0000-000000000001');

insert into files (id, storage_key, category, lifecycle_state, organization_id, uploaded_by, mime_type)
  values ('14000000-0000-0000-0000-0000000000f1', 'payment-evidence/test-1.png', 'payment_evidence', 'active', '14000000-0000-0000-0000-0000000000a1', '14000000-0000-0000-0000-000000000001', 'image/png');

select lives_ok(
  $$ insert into payment_proofs (payment_id, screenshot_file_id, transaction_reference, amount_claimed, method, transaction_datetime)
     values ('14000000-0000-0000-0000-0000000000e1','14000000-0000-0000-0000-0000000000f1','TXN-REF-1', 500, 'cbe', now()) $$,
  'a full evidence row (screenshot, reference, claimed amount, method, datetime) can be recorded'
);

select throws_ok(
  $$ insert into payment_proofs (payment_id, screenshot_file_id, transaction_reference, amount_claimed, method, transaction_datetime)
     values ('14000000-0000-0000-0000-0000000000e1', null, 'TXN-REF-2', 500, 'cbe', now()) $$,
  '23502',
  null,
  'screenshot_file_id is NOT NULL — a proof cannot exist without evidence'
);

select throws_like(
  $$ insert into payment_proofs (payment_id, screenshot_file_id, transaction_reference, amount_claimed, method, transaction_datetime)
     values ('14000000-0000-0000-0000-0000000000e1','14000000-0000-0000-0000-0000000000f1','TXN-REF-3', -50, 'cbe', now()) $$,
  '%amount_claimed%',
  'a non-positive claimed amount is rejected'
);

select throws_like(
  $$ insert into payment_proofs (payment_id, screenshot_file_id, transaction_reference, amount_claimed, method, transaction_datetime)
     values ('14000000-0000-0000-0000-0000000000e1','14000000-0000-0000-0000-0000000000f1','TXN-REF-4', 500, 'crypto_wallet', now()) $$,
  '%method%',
  'method must be one of payments.method''s own values (cbe/telebirr/usdt_trc20/payoneer, migration 0033) — kept in sync deliberately'
);

-- RLS: an org member of a DIFFERENT org than the payment cannot attach proof to it.
set session authorization authenticated;
select set_config('app.current_user_id', '14000000-0000-0000-0000-000000000002', false);
select throws_like(
  $$ insert into payment_proofs (payment_id, screenshot_file_id, transaction_reference, amount_claimed, method, transaction_datetime)
     values ('14000000-0000-0000-0000-0000000000e1','14000000-0000-0000-0000-0000000000f1','TXN-REF-5', 500, 'cbe', now()) $$,
  '%row-level security%',
  'an unrelated org''s member cannot attach payment evidence to someone else''s payment (RLS)'
);
reset session authorization;

-- The team payment-verification queue (src/app/(team)/team/payments/page.tsx)
-- reads exactly this projection — this is the regression this whole
-- migration exists to fix, made concrete as an assertion.
select is(
  (select transaction_reference from payment_proofs where payment_id = '14000000-0000-0000-0000-0000000000e1' order by uploaded_at limit 1),
  'TXN-REF-1',
  'the team payment queue''s query shape resolves transaction_reference to real data'
);
select is(
  (select amount_claimed from payment_proofs where payment_id = '14000000-0000-0000-0000-0000000000e1' order by uploaded_at limit 1),
  500::numeric,
  'the team payment queue''s query shape resolves amount_claimed to real data'
);

select is(
  (select count(*)::int from payment_proofs where payment_id = '14000000-0000-0000-0000-0000000000e1'),
  1,
  'only the one successful insert persisted — every rejected insert above was actually rolled back, not silently partially applied'
);

select * from finish();
rollback;
