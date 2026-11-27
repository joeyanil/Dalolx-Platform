-- pgTAP test: messaging (Phase 6) — 0023_messaging_hardening_and_realtime.sql.
-- Covers: project-conversation auto-creation, RLS scoping is narrow
-- (fn_is_project_accessible-style, NOT the broad fn_is_team() pattern
-- `projects`/`files` use), idempotent send, the removed messages_edit_own
-- policy actually has no effect, fn_edit_message/fn_hide_own_message/
-- fn_moderate_hide_message, fn_start_direct_conversation eligibility +
-- dedupe (blueprint §13 finding #8), fn_mark_conversation_read, and the
-- tightened conversations_insert policy (bypass-regression, same spirit as
-- 03_state_machine_and_bypass.sql).
begin;
select plan(33);

-- ---------------------------------------------------------------------------
-- Setup: Org A (client_a1, client_a2) with Project A; Org B (client_b1) with
-- Project B; team_pm assigned to Project A via project_members; team_eng is
-- team-side but NOT assigned to Project A and not an Org A member.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('11000000-0000-0000-0000-000000000001','client_a1@test'),
  ('11000000-0000-0000-0000-000000000002','client_a2@test'),
  ('11000000-0000-0000-0000-000000000003','client_b1@test'),
  ('11000000-0000-0000-0000-000000000004','team_pm@test'),
  ('11000000-0000-0000-0000-000000000005','team_eng@test');

insert into user_roles (user_id, role_id) values
  ('11000000-0000-0000-0000-000000000004', (select id from roles where key = 'project_manager')),
  ('11000000-0000-0000-0000-000000000005', (select id from roles where key = 'engineer'));

insert into organizations (id, name, kind) values
  ('11000000-0000-0000-0000-0000000000a1','Org A','client'),
  ('11000000-0000-0000-0000-0000000000a2','Org B','client');
insert into organization_members (organization_id, user_id, org_role) values
  ('11000000-0000-0000-0000-0000000000a1','11000000-0000-0000-0000-000000000001','org_admin'),
  ('11000000-0000-0000-0000-0000000000a1','11000000-0000-0000-0000-000000000002','org_admin'),
  ('11000000-0000-0000-0000-0000000000a2','11000000-0000-0000-0000-000000000003','org_admin');

insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('11000000-0000-0000-0000-0000000000b1','11000000-0000-0000-0000-0000000000a1','Project A','submitted','fixed_project','build_and_handoff'),
  ('11000000-0000-0000-0000-0000000000b2','11000000-0000-0000-0000-0000000000a2','Project B','submitted','fixed_project','build_and_handoff');
insert into project_members (project_id, user_id, role_on_project) values
  ('11000000-0000-0000-0000-0000000000b1','11000000-0000-0000-0000-000000000004','lead');
insert into profiles (id, full_name) values
  ('11000000-0000-0000-0000-000000000004','Team PM'),
  ('11000000-0000-0000-0000-000000000003','Client B1')
  on conflict (id) do update set full_name = excluded.full_name;

-- ---------------------------------------------------------------------------
-- Auto-creation (§4)
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from conversations where project_id = '11000000-0000-0000-0000-0000000000b1' and type = 'project'),
  1, 'Project A got exactly one project conversation on insert'
);
select is(
  (select count(*)::int from conversations where project_id = '11000000-0000-0000-0000-0000000000b2' and type = 'project'),
  1, 'Project B got its own, distinct project conversation'
);

-- ---------------------------------------------------------------------------
-- RLS read scoping is narrow: org member yes, team member yes (assigned),
-- team member no (unassigned, unlike the broad fn_is_team() pattern
-- projects/files use), outside org no.
-- ---------------------------------------------------------------------------
set session authorization authenticated;

select set_config('app.current_user_id', '11000000-0000-0000-0000-000000000001', false);
select is(
  (select count(*)::int from conversations where project_id = '11000000-0000-0000-0000-0000000000b1'),
  1, 'Org A member can see Project A''s conversation'
);

select set_config('app.current_user_id', '11000000-0000-0000-0000-000000000003', false);
select is(
  (select count(*)::int from conversations where project_id = '11000000-0000-0000-0000-0000000000b1'),
  0, 'Org B member cannot see Project A''s conversation'
);

select set_config('app.current_user_id', '11000000-0000-0000-0000-000000000005', false);
select is(
  (select count(*)::int from conversations where project_id = '11000000-0000-0000-0000-0000000000b1'),
  0, 'a team member NOT assigned to Project A cannot see its conversation (narrow scoping, not fn_is_team())'
);

select set_config('app.current_user_id', '11000000-0000-0000-0000-000000000004', false);
select is(
  (select count(*)::int from conversations where project_id = '11000000-0000-0000-0000-0000000000b1'),
  1, 'the team member assigned via project_members CAN see it'
);

-- ---------------------------------------------------------------------------
-- fn_send_message: the actual send path routes use (§5b)
-- ---------------------------------------------------------------------------
-- Phase 10 (migration 0038): SECURITY DEFINER mutation functions are no longer executable by
-- `authenticated` — in production the Next.js route calls them through the admin client, i.e.
-- as `service_role`. This block therefore runs AS service_role (the real call path); calling it
-- as `authenticated` was testing a path real users must never have (23_function_execute_privileges.sql
-- asserts they cannot). The RLS read/insert assertions elsewhere in this file stay `authenticated`.
reset session authorization;
set session authorization service_role;
select lives_ok(
  $$ select fn_send_message(
       (select id from conversations where project_id = '11000000-0000-0000-0000-0000000000b1'),
       '11000000-0000-0000-0000-000000000001', 'fn-key-1', 'sent via fn_send_message', '{}'
     ) $$,
  'fn_send_message succeeds for an authorized member'
);
create temporary table send_retry as
  select (fn_send_message(
    (select id from conversations where project_id = '11000000-0000-0000-0000-0000000000b1'),
    '11000000-0000-0000-0000-000000000001', 'fn-key-1', 'sent via fn_send_message', '{}'
  )).id as message_id;
select is(
  (select (fn_send_message(
    (select id from conversations where project_id = '11000000-0000-0000-0000-0000000000b1'),
    '11000000-0000-0000-0000-000000000001', 'fn-key-1', 'a different body this time', '{}'
  )).id),
  (select message_id from send_retry),
  'retrying with the same client_message_id returns the original row, not a new one (Invariant 15)'
);
select throws_like(
  $$ select fn_send_message(
       (select id from conversations where project_id = '11000000-0000-0000-0000-0000000000b1'),
       '11000000-0000-0000-0000-000000000001', 'fn-key-empty', '', '{}'
     ) $$,
  '%needs a body or at least one attachment%',
  'an empty body with no attachments is rejected'
);
select throws_like(
  $$ select fn_send_message(
       (select id from conversations where project_id = '11000000-0000-0000-0000-0000000000b1'),
       '11000000-0000-0000-0000-000000000003', 'fn-key-outsider', 'sneaking in', '{}'
     ) $$,
  '%not a member%',
  'fn_send_message rejects a non-member actor regardless of what the caller claims'
);

reset session authorization;
set session authorization authenticated;

-- ---------------------------------------------------------------------------
-- Send / idempotency / cross-tenant denial (raw insert — messages_insert RLS
-- remains a second, redundant enforcement layer under fn_send_message per
-- Invariant 0, so it stays covered directly too)
-- ---------------------------------------------------------------------------
select set_config('app.current_user_id', '11000000-0000-0000-0000-000000000001', false);
select lives_ok(
  $$ insert into messages (id, conversation_id, sender_id, client_message_id, body)
     values ('11000000-0000-0000-0000-000000000c01',
             (select id from conversations where project_id = '11000000-0000-0000-0000-0000000000b1'),
             '11000000-0000-0000-0000-000000000001', 'client-key-1', 'hello from Org A') $$,
  'Org A member can send into Project A''s conversation'
);
select throws_like(
  $$ insert into messages (conversation_id, sender_id, client_message_id, body)
     values ((select id from conversations where project_id = '11000000-0000-0000-0000-0000000000b1'),
             '11000000-0000-0000-0000-000000000001', 'client-key-1', 'duplicate retry') $$,
  '%duplicate key%',
  'retrying the same client_message_id hits the unique constraint (Invariant 15 — API layer treats this as a no-op, not an error)'
);

select set_config('app.current_user_id', '11000000-0000-0000-0000-000000000003', false);
select throws_like(
  $$ insert into messages (conversation_id, sender_id, client_message_id, body)
     values ((select id from conversations where project_id = '11000000-0000-0000-0000-0000000000b1'),
             '11000000-0000-0000-0000-000000000003', 'client-key-x', 'sneaking in') $$,
  '%row-level security%',
  'Org B member cannot send into Project A''s conversation'
);

-- ---------------------------------------------------------------------------
-- messages_edit_own is gone: a direct client UPDATE now silently affects 0
-- rows rather than being enforced by a (broad, unsafe) RLS policy.
-- ---------------------------------------------------------------------------
select set_config('app.current_user_id', '11000000-0000-0000-0000-000000000001', false);
update messages set body = 'edited via raw UPDATE' where id = '11000000-0000-0000-0000-000000000c01';
select is(
  (select body from messages where id = '11000000-0000-0000-0000-000000000c01'),
  'hello from Org A',
  'a raw client UPDATE no longer touches the row — messages_edit_own was removed, not narrowed'
);

-- Tightened conversations_insert (§3): a plain client can no longer forge a
-- conversations row for an arbitrary project just by setting type='project'.
select throws_like(
  $$ insert into conversations (type, project_id) values ('project', '11000000-0000-0000-0000-0000000000b1') $$,
  '%row-level security%',
  'a non-team client can no longer INSERT a conversations row directly'
);
reset session authorization;

-- ---------------------------------------------------------------------------
-- fn_edit_message / fn_hide_own_message / fn_moderate_hide_message
-- ---------------------------------------------------------------------------
select lives_ok(
  $$ select fn_edit_message('11000000-0000-0000-0000-000000000c01', '11000000-0000-0000-0000-000000000001', 'edited via fn_edit_message') $$,
  'the original sender can edit their own message'
);
select is(
  (select body from messages where id = '11000000-0000-0000-0000-000000000c01'),
  'edited via fn_edit_message', 'the edit actually applied'
);
select is(
  (select previous_body from message_edits where message_id = '11000000-0000-0000-0000-000000000c01'),
  'hello from Org A', 'the pre-edit body was preserved in message_edits before the update (spec §6)'
);
select throws_like(
  $$ select fn_edit_message('11000000-0000-0000-0000-000000000c01', '11000000-0000-0000-0000-000000000002', 'not mine to edit') $$,
  '%only the original sender%',
  'a different Org A member (not the sender) cannot edit the message'
);
select throws_like(
  $$ select fn_edit_message('11000000-0000-0000-0000-000000000c01', '11000000-0000-0000-0000-000000000001', '   ') $$,
  '%cannot be empty%',
  'an all-whitespace edit is rejected'
);

select lives_ok(
  $$ select fn_hide_own_message('11000000-0000-0000-0000-000000000c01', '11000000-0000-0000-0000-000000000001') $$,
  'the sender can hide their own message'
);
select throws_like(
  $$ select fn_edit_message('11000000-0000-0000-0000-000000000c01', '11000000-0000-0000-0000-000000000001', 'too late now') $$,
  '%hidden and can no longer be edited%',
  'a hidden message can no longer be edited'
);

select throws_like(
  $$ select fn_moderate_hide_message('11000000-0000-0000-0000-000000000c01', '11000000-0000-0000-0000-000000000001') $$,
  '%only a team participant%',
  'a non-team user cannot moderate-hide a message'
);
select lives_ok(
  $$ select fn_moderate_hide_message('11000000-0000-0000-0000-000000000c01', '11000000-0000-0000-0000-000000000004') $$,
  'a team member can moderate-hide a message (route handler is responsible for the audit log entry)'
);

-- ---------------------------------------------------------------------------
-- fn_start_direct_conversation: eligibility + dedupe. NOTE: 0024 (applied
-- after this migration in the real migration order) rewrites this
-- function's eligibility rule and error message per the founder's
-- decisions — team-internal DMs, allowed here under 0023's original
-- default, are removed there. Since pgTAP runs against the fully-migrated
-- database, what's actually in effect by the time this test runs is
-- 0024's version — asserted here accordingly, not against 0023's
-- superseded behavior. Full eligibility-matrix coverage lives in
-- 12_messaging_founder_decisions.sql; this block only re-confirms dedupe
-- still works against the final function.
-- ---------------------------------------------------------------------------
select throws_like(
  $$ select fn_start_direct_conversation('11000000-0000-0000-0000-000000000003', '11000000-0000-0000-0000-000000000001') $$,
  '%DM eligibility requires%',
  'two clients from unrelated orgs with no shared project cannot DM'
);
select throws_like(
  $$ select fn_start_direct_conversation('11000000-0000-0000-0000-000000000005', '11000000-0000-0000-0000-000000000004') $$,
  '%DM eligibility requires%',
  'team_eng and team_pm still cannot DM — under 0025''s role-agnostic rule this is because team_eng holds no project_members/organization_members row at all (0024''s original reason, "both happen to hold a team-side role", no longer applies or is consulted)'
);

create temporary table dm_pair as
  select fn_start_direct_conversation('11000000-0000-0000-0000-000000000001', '11000000-0000-0000-0000-000000000004') as conversation_id;
select is(
  (select fn_start_direct_conversation('11000000-0000-0000-0000-000000000004', '11000000-0000-0000-0000-000000000001')),
  (select conversation_id from dm_pair),
  'starting the same DM a second time (either argument order) reuses the existing thread, not a duplicate'
);
select is(
  (select count(*)::int from conversation_members where conversation_id = (select conversation_id from dm_pair)),
  2, 'the reused thread still has exactly two members, not four'
);

-- ---------------------------------------------------------------------------
-- fn_mark_conversation_read: lazily creates the per-user row for project
-- conversations (§2/§7), and enforces membership.
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from conversation_members
   where conversation_id = (select id from conversations where project_id = '11000000-0000-0000-0000-0000000000b1')
     and user_id = '11000000-0000-0000-0000-000000000002'),
  0, 'before the first read, no conversation_members row exists yet for this Org A member (lazy by design)'
);
select lives_ok(
  $$ select fn_mark_conversation_read((select id from conversations where project_id = '11000000-0000-0000-0000-0000000000b1'), '11000000-0000-0000-0000-000000000002') $$,
  'an authorized member can mark the project conversation read'
);
select throws_like(
  $$ select fn_mark_conversation_read((select id from conversations where project_id = '11000000-0000-0000-0000-0000000000b1'), '11000000-0000-0000-0000-000000000003') $$,
  '%not a member%',
  'an Org B user cannot mark Project A''s conversation read'
);

-- ---------------------------------------------------------------------------
-- profiles visibility (§9): narrowly extended to conversation-plausible
-- pairs only, not thrown open.
-- ---------------------------------------------------------------------------
set session authorization authenticated;
select set_config('app.current_user_id', '11000000-0000-0000-0000-000000000001', false);
select is(
  (select count(*)::int from profiles where id = '11000000-0000-0000-0000-000000000004'),
  1, 'an Org A client can see the display name of the team lead assigned to their project'
);
select is(
  (select count(*)::int from profiles where id = '11000000-0000-0000-0000-000000000003'),
  0, 'that same Org A client still cannot see an unrelated Org B client''s profile'
);
reset session authorization;

select * from finish();
rollback;
