-- Phase 8 continuation. Master Spec §11.2 / 08_PAYMENT_COMMERCIAL_SPEC.md §7:
-- a payment proof must carry a screenshot, transaction/reference id, claimed
-- amount, method, and transaction date/time — manual verification IS the
-- trust-control mechanism while the company is small, and it has nothing to
-- verify against without this evidence.
--
-- payment_proofs as originally created (0005, FK'd in 0008) only ever had
-- (id, payment_id, file_id, uploaded_at). docs/architecture/02_DATABASE_SPEC.md
-- has always *described* the richer shape below, and the already-built team
-- payment-verification queue (src/app/(team)/team/payments/page.tsx) already
-- queries transaction_reference/amount_claimed/transaction_datetime as if
-- they existed — they never did, so that page has been reading columns that
-- don't exist since the moment it was written. Per this repo's own authority
-- order (spec is law; if code disagrees, fix the code via a migration, never
-- silently match the weaker shape), this brings the table to what was always
-- intended, rather than leaving the queue page permanently broken.
--
-- No production data can exist yet (no real Supabase project has been
-- linked/bootstrapped per CONTINUATION_HANDOFF.md's own "Owner bootstrap"
-- note), but every ADD COLUMN below still takes a default and drops it
-- immediately after, matching migration 0027's own precedent for widening a
-- table safely rather than assuming an empty table.

alter table payment_proofs rename column file_id to screenshot_file_id;
alter table payment_proofs alter column screenshot_file_id set not null;

alter table payment_proofs add column transaction_reference text not null default '';
alter table payment_proofs alter column transaction_reference drop default;

alter table payment_proofs add column amount_claimed numeric(19,4) not null default 0 check (amount_claimed > 0);
alter table payment_proofs alter column amount_claimed drop default;

-- Mirrors payments.method's own CHECK (migration 0005) exactly — a proof's
-- claimed method and its parent payment's method should never silently
-- diverge, even though they're two separate columns on two separate tables
-- (payments.method is set once at submission from the same form value).
alter table payment_proofs add column method text not null default 'bank_transfer'
  check (method in ('bank_transfer','mobile_money','other'));
alter table payment_proofs alter column method drop default;

alter table payment_proofs add column transaction_datetime timestamptz not null default now();
alter table payment_proofs alter column transaction_datetime drop default;

comment on column payment_proofs.screenshot_file_id is
  'References a files row with category = payment_evidence. Renamed from file_id (0005/0008) for clarity now that milestone_deliverables and message_attachments also have their own file_id columns on other tables.';
