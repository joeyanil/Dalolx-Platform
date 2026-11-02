-- ============================================================================
-- Phase 12 — email delivery queue: retry, failure record, alert (01_SYSTEM_ARCHITECTURE.md §6/§7: email_retry).
--
-- Found in review: sendNotificationEmail() awaited resend.emails.send() and ignored its return value. The Resend SDK
-- (v4) does NOT throw on API errors (bad key, unverified domain, rate limit); it RETURNS { data, error }. So every failed
-- email was silently dropped, with not even a console line. And a thrown failure was a single console.error: no retry, no record.
--
-- email_deliveries makes every email attempt a row: pending -> sent | failed. Only data needed to retry is stored (user id,
-- the already-composed subject/body/link); the recipient ADDRESS is re-read from auth at send time, never copied here.
-- fn_claim_email_deliveries leases due rows (FOR UPDATE SKIP LOCKED + a short next_attempt_at) so two workers can never send
-- the same row at once. Additive only; service_role-only writes, founders/owner may read (observability).
-- ============================================================================

create table email_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  subject text not null,
  body text not null,
  link text,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  attempts smallint not null default 0 check (attempts >= 0),
  last_error text,
  permanent_failure boolean not null default false,
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  alerted_at timestamptz,
  constraint email_deliveries_sent_has_time check ((status = 'sent') = (sent_at is not null))
);
create index email_deliveries_due_idx on email_deliveries (next_attempt_at) where status = 'pending';
create index email_deliveries_unalerted_failed_idx on email_deliveries (created_at) where status = 'failed' and alerted_at is null;
create index email_deliveries_user_idx on email_deliveries (user_id, created_at desc);

alter table email_deliveries enable row level security;
alter table email_deliveries force row level security;
create policy email_deliveries_read on email_deliveries for select using (fn_is_founder_or_owner());
revoke insert, update, delete, truncate on email_deliveries from anon, authenticated;
revoke all on email_deliveries from anon;

-- Lease up to p_limit due rows for sending. The lease is p_lease_minutes: if the worker dies mid-send, the row simply
-- becomes due again after that. Rows that have used all attempts are never leased (the job marks them failed).
create or replace function fn_claim_email_deliveries(p_limit integer, p_lease_minutes integer default 10)
returns setof email_deliveries
language sql
security definer
set search_path = public, pg_temp
as $$
  update email_deliveries d
     set next_attempt_at = now() + make_interval(mins => p_lease_minutes)
   where d.id in (
     select id from email_deliveries
      where status = 'pending' and next_attempt_at <= now()
      order by next_attempt_at
      limit greatest(1, least(p_limit, 200))
      for update skip locked
   )
  returning d.*;
$$;

revoke execute on function fn_claim_email_deliveries(integer, integer) from public, anon, authenticated;
grant execute on function fn_claim_email_deliveries(integer, integer) to service_role;
