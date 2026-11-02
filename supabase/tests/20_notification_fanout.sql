-- pgTAP test: fn_emit_notification_event (migration 0027), the sole
-- fan-out entrypoint into notification_events/notifications (Phase 7 —
-- 06_MESSAGING_NOTIFICATION_SPEC.md §9/§10, 01_SYSTEM_ARCHITECTURE.md §6).
-- Exercises the DB-layer half of the Phase 7 DoD directly, against a real
-- Postgres instance, not a mock: in-app row creation, Critical bypassing an
-- explicit opt-out, absence-of-preference-row meaning enabled (not
-- "unset"), the denormalized title/body/link fix from 0027, append-only
-- event logging even with zero recipients, input validation, and the
-- EXECUTE-revoked security boundary that migration 0027's own header
-- comment calls out as the one thing standing between "any authenticated
-- user" and spamming arbitrary notifications into another user's inbox.
--
-- The email half of the DoD ("queued email") has no SQL surface at all —
-- src/server/notifications/events.ts calls this function then separately
-- calls sendNotificationEmail() in application code — so it is covered
-- instead by tests/unit/notifications/domain-events.test.ts, which exercises
-- the actual recipient-computation and preference-gating logic against a
-- fake Supabase client double. Called directly here (no `set role
-- authenticated`, except where T10 specifically requires it) because this
-- function is SECURITY DEFINER and only ever meant to be invoked over the
-- admin/service-role client, exactly the convention 04_payments.sql already
-- uses for fn_verify_payment.
begin;
select plan(13);

insert into auth.users (id, email) values
  ('95000000-0000-0000-0000-000000000001', 'recipient-critical@test'),
  ('95000000-0000-0000-0000-000000000002', 'recipient-important-off@test'),
  ('95000000-0000-0000-0000-000000000003', 'recipient-important-default@test'),
  ('95000000-0000-0000-0000-000000000004', 'recipient-multi-a@test'),
  ('95000000-0000-0000-0000-000000000005', 'recipient-multi-b@test');

insert into notification_preferences (user_id, channel, event_type, enabled) values
  -- T2 fixture: explicitly opted out of in-app delivery for a non-critical
  -- type — must be honored.
  ('95000000-0000-0000-0000-000000000002', 'in_app', 'payment.verified', false),
  -- T1 fixture: same opt-out, but for dispute.opened, which is Critical —
  -- must be ignored per 06_MESSAGING_NOTIFICATION_SPEC.md §10.
  ('95000000-0000-0000-0000-000000000001', 'in_app', 'dispute.opened', false);

-- ============================================================================
-- T1: Critical priority delivers in-app regardless of an explicit opt-out.
-- ============================================================================
select lives_ok(
  $$ select fn_emit_notification_event(
       'dispute.opened', 'milestones', '95000000-0000-0000-0000-0000000000e1'::uuid, 'critical', '{}'::jsonb,
       'A milestone was disputed', 'test body', '/team/projects/x',
       array['95000000-0000-0000-0000-000000000001']::uuid[]
     ) $$,
  'fn_emit_notification_event succeeds for a critical event'
);
select isnt(
  (select n.id from notifications n
     join notification_events e on e.id = n.notification_event_id
     where n.user_id = '95000000-0000-0000-0000-000000000001' and e.event_type = 'dispute.opened'),
  null,
  'Critical priority still delivers in-app despite the recipient having opted out'
);

-- ============================================================================
-- T2: non-Critical priority honors an explicit opt-out (no row created).
-- ============================================================================
select fn_emit_notification_event(
  'payment.verified', 'payments', '95000000-0000-0000-0000-0000000000e2'::uuid, 'important', '{}'::jsonb,
  'Payment verified', 'test body', '/dashboard/payments',
  array['95000000-0000-0000-0000-000000000002']::uuid[]
);
select is(
  (select count(*)::int from notifications n join notification_events e on e.id = n.notification_event_id
     where n.user_id = '95000000-0000-0000-0000-000000000002' and e.event_type = 'payment.verified'),
  0,
  'Important priority honors an explicit in_app opt-out — no row created'
);

-- ============================================================================
-- T3: absence of any preference row means enabled (the column's own
-- default), not "unset" — an explicit `not found` branch in the function
-- per its own comment, not coalesce() over zero rows.
-- ============================================================================
select fn_emit_notification_event(
  'milestone.delivered', 'milestones', '95000000-0000-0000-0000-0000000000e3'::uuid, 'important', '{}'::jsonb,
  'A milestone is ready for your review', 'test body', '/dashboard/projects/x/milestones',
  array['95000000-0000-0000-0000-000000000003']::uuid[]
);
select is(
  (select count(*)::int from notifications n join notification_events e on e.id = n.notification_event_id
     where n.user_id = '95000000-0000-0000-0000-000000000003' and e.event_type = 'milestone.delivered'),
  1,
  'No preference row at all defaults to enabled — a row is still created'
);

-- ============================================================================
-- T4-T7: denormalized title/body/link land on the notifications row exactly
-- as passed (migration 0027's fix for the 02_DATABASE_SPEC.md §10 vs 0009
-- mismatch), and notification_events itself carries priority/entity linkage.
-- ============================================================================
select is(
  (select title from notifications where user_id = '95000000-0000-0000-0000-000000000003' order by created_at desc limit 1),
  'A milestone is ready for your review',
  'notifications.title carries the exact denormalized text passed in'
);
select is(
  (select link from notifications where user_id = '95000000-0000-0000-0000-000000000003' order by created_at desc limit 1),
  '/dashboard/projects/x/milestones',
  'notifications.link carries the exact denormalized link passed in'
);
select is(
  (select priority from notification_events where event_type = 'milestone.delivered' order by created_at desc limit 1),
  'important',
  'notification_events.priority is stored as passed'
);
select is(
  (select entity_id from notification_events where event_type = 'milestone.delivered' order by created_at desc limit 1),
  '95000000-0000-0000-0000-0000000000e3'::uuid,
  'notification_events.entity_id links back to the source row'
);

-- ============================================================================
-- T8: multiple recipients each get their own notifications row from one
-- fan-out call — message.new's actual shape (one event, several recipients).
-- ============================================================================
select fn_emit_notification_event(
  'message.new', 'conversations', '95000000-0000-0000-0000-0000000000e4'::uuid, 'normal', '{}'::jsonb,
  'New message', 'hello', '/dashboard/messages/x',
  array['95000000-0000-0000-0000-000000000004','95000000-0000-0000-0000-000000000005']::uuid[]
);
select is(
  (select count(*)::int from notifications n join notification_events e on e.id = n.notification_event_id
     where e.event_type = 'message.new'
       and n.user_id in ('95000000-0000-0000-0000-000000000004','95000000-0000-0000-0000-000000000005')),
  2,
  'a single fan-out call creates one row per recipient'
);

-- ============================================================================
-- T9: an event with zero recipients still logs the append-only event — the
-- business event happened even if nobody was eligible to be told in-app.
-- ============================================================================
select fn_emit_notification_event(
  'system.no_recipients_test', 'projects', '95000000-0000-0000-0000-0000000000e5'::uuid, 'normal', '{}'::jsonb,
  'test', null, null, array[]::uuid[]
);
select is(
  (select count(*)::int from notification_events where event_type = 'system.no_recipients_test'),
  1,
  'a fan-out call with zero recipients still records the notification_event'
);

-- ============================================================================
-- T10-T11: input validation — invalid priority and a missing title are both
-- rejected before any row is written.
-- ============================================================================
select throws_ok(
  $$ select fn_emit_notification_event('x.y', 'projects', '95000000-0000-0000-0000-0000000000e6'::uuid, 'urgent', '{}'::jsonb, 'title', null, null, array[]::uuid[]) $$,
  '23514'::char(5),
  null,
  'an invalid priority is rejected'
);
select throws_ok(
  $$ select fn_emit_notification_event('x.y', 'projects', '95000000-0000-0000-0000-0000000000e6'::uuid, 'normal', '{}'::jsonb, '', null, null, array[]::uuid[]) $$,
  '23514'::char(5),
  null,
  'an empty title is rejected'
);

-- ============================================================================
-- T12: the security boundary migration 0027's own header comment calls out
-- explicitly — EXECUTE must not be reachable by an ordinary authenticated
-- user, or any client could spam arbitrary notifications into any inbox.
-- Superusers bypass ACL checks entirely, so this must run as the real
-- `authenticated` role (same discipline 16/17 already use for RLS), not the
-- postgres role every other assertion in this file runs as.
-- ============================================================================
set role authenticated;
select throws_ok(
  $$ select fn_emit_notification_event('x.y', 'projects', '95000000-0000-0000-0000-0000000000e7'::uuid, 'normal', '{}'::jsonb, 'title', null, null, array[]::uuid[]) $$,
  '42501'::char(5),
  null,
  'EXECUTE on fn_emit_notification_event is not reachable by the authenticated role'
);
reset role;

select * from finish();
rollback;
