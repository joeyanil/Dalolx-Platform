-- pgTAP test: founder-decision reconciliation (Phase 6) —
-- 0024_messaging_founder_decisions.sql.
begin;
select plan(26);

insert into auth.users (id, email) values
  ('12000000-0000-0000-0000-000000000001','client1@test'),
  ('12000000-0000-0000-0000-000000000002','client2@test'),
  ('12000000-0000-0000-0000-000000000003','dev1@test'),
  ('12000000-0000-0000-0000-000000000004','admin1@test'),
  ('12000000-0000-0000-0000-000000000009','owner1@test');

-- Bootstrap an owner purely so the founder-tier grant further down (0025's
-- moderate_messages case) has a legitimate approver — Invariant 2 requires
-- approved_by to match the actual current owner from system_owners, which
-- otherwise doesn't exist at all in this file's fixtures.
select fn_grant_owner('12000000-0000-0000-0000-000000000009', null);

insert into user_roles (user_id, role_id) values
  ('12000000-0000-0000-0000-000000000003', (select id from roles where key = 'engineer')),
  ('12000000-0000-0000-0000-000000000004', (select id from roles where key = 'admin'));

insert into organizations (id, name, kind) values ('12000000-0000-0000-0000-0000000000a1','Org C','client');
insert into organization_members (organization_id, user_id, org_role) values
  ('12000000-0000-0000-0000-0000000000a1','12000000-0000-0000-0000-000000000001','org_admin'),
  ('12000000-0000-0000-0000-0000000000a1','12000000-0000-0000-0000-000000000002','org_admin');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('12000000-0000-0000-0000-0000000000b1','12000000-0000-0000-0000-0000000000a1','Project C','submitted','fixed_project','build_and_handoff');
insert into project_members (project_id, user_id, role_on_project) values
  ('12000000-0000-0000-0000-0000000000b1','12000000-0000-0000-0000-000000000003','lead');

-- ---------------------------------------------------------------------------
-- DM eligibility: Client<->Developer sharing a project only (§1)
-- ---------------------------------------------------------------------------
select lives_ok(
  $$ select fn_start_direct_conversation('12000000-0000-0000-0000-000000000003', '12000000-0000-0000-0000-000000000001') $$,
  'a client can DM the developer assigned to their shared project'
);
select throws_like(
  $$ select fn_start_direct_conversation('12000000-0000-0000-0000-000000000002', '12000000-0000-0000-0000-000000000001') $$,
  '%DM eligibility requires%',
  'two clients (no developer involved) can no longer DM under the narrowed founder policy'
);
select throws_like(
  $$ select fn_start_direct_conversation('12000000-0000-0000-0000-000000000004', '12000000-0000-0000-0000-000000000003') $$,
  '%DM eligibility requires%',
  'admin1 and dev1 still cannot DM — under 0025''s role-agnostic rule this is because admin1 has no project_members/organization_members row at all (not because both happen to hold a team-side `roles` entry, which is no longer consulted)'
);

-- 1-to-1 hard safeguard (§1): even the fn_is_team()-gated tooling path can't
-- add a third member to an existing direct conversation.
create temporary table dm1 as
  select fn_start_direct_conversation('12000000-0000-0000-0000-000000000003', '12000000-0000-0000-0000-000000000001') as id;
-- Same reasoning as root_msg in 13_messaging_deferred_features.sql: this
-- table's default owner-only privileges wouldn't survive the `set session
-- authorization authenticated` switch further down this file.
grant select on dm1 to authenticated;
select throws_like(
  $$ insert into conversation_members (conversation_id, user_id)
     values ((select id from dm1), '12000000-0000-0000-0000-000000000004') $$,
  '%strictly 1-to-1%',
  'a direct conversation can never grow past two members, regardless of who tries'
);

-- ---------------------------------------------------------------------------
-- 0025: DM eligibility is now purely project_members/organization_members
-- structure, not a `roles`/fn_is_team() lookup — proven here with a user who
-- holds zero `user_roles` rows (not even 'client'), assigned to Project C
-- via project_members only. If fn_is_team() were still consulted anywhere in
-- this path this user would be eligible under neither of its branches (not
-- team, not "client-shaped" either) and this would throw instead of
-- succeeding.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values ('12000000-0000-0000-0000-000000000006','roleless-pm-assignee@test');
insert into project_members (project_id, user_id, role_on_project) values
  ('12000000-0000-0000-0000-0000000000b1','12000000-0000-0000-0000-000000000006','contributor');
select lives_ok(
  $$ select fn_start_direct_conversation('12000000-0000-0000-0000-000000000006', '12000000-0000-0000-0000-000000000002') $$,
  'a project_members assignee with no `roles` row at all can still DM a client on that project — eligibility is assignment-based, not role-based (0025)'
);

-- ---------------------------------------------------------------------------
-- 0025: moderate_messages now includes founder (0024 only granted
-- admin/project_manager — see 0025's header comment for why founder was
-- actually missing despite the "founders get everything" claim).
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values ('12000000-0000-0000-0000-000000000007','founder1@test');
insert into user_roles (user_id, role_id, approved_by) values
  ('12000000-0000-0000-0000-000000000007', (select id from roles where key = 'founder'), '12000000-0000-0000-0000-000000000009');
select is(
  (select fn_has_permission('moderate_messages', '12000000-0000-0000-0000-000000000007')),
  true, 'a founder holds moderate_messages without needing an explicit admin/PM role grant (0025)'
);

-- ---------------------------------------------------------------------------
-- Blocking (§5) — affects both new-conversation eligibility and sending on
-- an existing thread, symmetric in either direction.
-- ---------------------------------------------------------------------------
select lives_ok(
  $$ select fn_block_user('12000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000003') $$,
  'a client can block a developer'
);
select is(
  (select fn_is_blocked('12000000-0000-0000-0000-000000000003', '12000000-0000-0000-0000-000000000001')),
  true, 'the block is symmetric regardless of which side is checked'
);
select throws_like(
  $$ select fn_send_message((select id from dm1), '12000000-0000-0000-0000-000000000001', 'blocked-key-1', 'still trying', '{}') $$,
  '%blocked%',
  'sending on an existing thread is blocked too, not just starting a new one'
);
select lives_ok(
  $$ select fn_unblock_user('12000000-0000-0000-0000-000000000001', '12000000-0000-0000-0000-000000000003') $$,
  'unblocking restores the ability to send'
);
select lives_ok(
  $$ select fn_send_message((select id from dm1), '12000000-0000-0000-0000-000000000001', 'unblocked-key-1', 'works again', '{}') $$,
  'sending succeeds again after unblocking'
);

-- ---------------------------------------------------------------------------
-- Leave / rejoin (§3) — hides from the active list, preserves history,
-- restartable via fn_start_direct_conversation itself.
-- ---------------------------------------------------------------------------
select lives_ok(
  $$ select fn_leave_conversation((select id from dm1), '12000000-0000-0000-0000-000000000001') $$,
  'a client can leave a direct conversation'
);
select is(
  (select left_at is not null from conversation_members where conversation_id = (select id from dm1) and user_id = '12000000-0000-0000-0000-000000000001'),
  true, 'left_at is set, but the row (and history) is retained, not deleted'
);
select lives_ok(
  $$ select fn_start_direct_conversation('12000000-0000-0000-0000-000000000003', '12000000-0000-0000-0000-000000000001') $$,
  'starting the same DM again after leaving reuses the thread and clears left_at (rejoin-by-restart)'
);
select is(
  (select left_at from conversation_members where conversation_id = (select id from dm1) and user_id = '12000000-0000-0000-0000-000000000001'),
  null, 'left_at was cleared by the rejoin'
);

-- ---------------------------------------------------------------------------
-- Archive (§3) — Project Team Member only (0025; retires the "Developer"/
-- fn_is_team() wording — see 0025's header comment).
-- ---------------------------------------------------------------------------
select throws_like(
  $$ select fn_archive_conversation((select id from dm1), '12000000-0000-0000-0000-000000000001') $$,
  '%only the Project Team Member%',
  'a client cannot archive a conversation'
);
select lives_ok(
  $$ select fn_archive_conversation((select id from dm1), '12000000-0000-0000-0000-000000000003') $$,
  'the project team member assigned to Project C can archive the thread they share with its client'
);

-- ---------------------------------------------------------------------------
-- Admin/moderator full visibility (§8) — explicit permission, not blanket
-- fn_is_team(); an unrelated developer still does NOT get it.
-- ---------------------------------------------------------------------------
set session authorization authenticated;
select set_config('app.current_user_id', '12000000-0000-0000-0000-000000000004', false);
select is(
  (select count(*)::int from conversations where id = (select id from dm1)),
  1, 'an admin (moderate_messages) can read a direct conversation they are not a participant in'
);
reset session authorization;

insert into auth.users (id, email) values ('12000000-0000-0000-0000-000000000005','dev2-unrelated@test');
insert into user_roles (user_id, role_id) values
  ('12000000-0000-0000-0000-000000000005', (select id from roles where key = 'engineer'));
set session authorization authenticated;
select set_config('app.current_user_id', '12000000-0000-0000-0000-000000000005', false);
select is(
  (select count(*)::int from conversations where id = (select id from dm1)),
  0, 'an unrelated developer (no moderate_messages permission) still cannot see a DM they are not part of'
);
reset session authorization;

-- ---------------------------------------------------------------------------
-- Rate limiting (§7) — DB-layer, configurable via system_settings.
-- ---------------------------------------------------------------------------
update system_settings set value = '2' where key = 'rate_limit.messages_per_minute';
select lives_ok(
  $$ select fn_send_message(
       (select id from conversations where project_id = '12000000-0000-0000-0000-0000000000b1'),
       '12000000-0000-0000-0000-000000000003', 'rl-key-1', 'one', '{}'
     ) $$,
  'first message under the (lowered, for this test) limit succeeds'
);
select lives_ok(
  $$ select fn_send_message(
       (select id from conversations where project_id = '12000000-0000-0000-0000-0000000000b1'),
       '12000000-0000-0000-0000-000000000003', 'rl-key-2', 'two', '{}'
     ) $$,
  'second message still within the limit succeeds'
);
select throws_like(
  $$ select fn_send_message(
       (select id from conversations where project_id = '12000000-0000-0000-0000-0000000000b1'),
       '12000000-0000-0000-0000-000000000003', 'rl-key-3', 'three', '{}'
     ) $$,
  '%rate limit exceeded%',
  'third message within the same minute is rejected once the (lowered) limit is hit'
);

-- ---------------------------------------------------------------------------
-- Regression: full visibility (§8) must never extend to sending or to
-- becoming a phantom 3rd member of a direct conversation. Caught in review
-- after the first version of this migration folded the moderation
-- permission into the single fn_is_conversation_member predicate used by
-- both reads and fn_send_message's gate. Uses a fresh DM, not the already-
-- archived dm1, so this is specifically about membership, not archival.
-- ---------------------------------------------------------------------------
create temporary table dm2 as
  select fn_start_direct_conversation('12000000-0000-0000-0000-000000000003', '12000000-0000-0000-0000-000000000002') as id;
select throws_like(
  $$ select fn_send_message((select id from dm2), '12000000-0000-0000-0000-000000000004', 'mod-key-1', 'I can see this but should not be able to send it', '{}') $$,
  '%not a member%',
  'an admin with moderate_messages (full READ visibility) still cannot SEND into a DM they are not actually part of'
);
select lives_ok(
  $$ select fn_mark_conversation_read((select id from dm2), '12000000-0000-0000-0000-000000000004') $$,
  'an admin marking a DM read via moderation visibility is a no-op, not an error (would otherwise hit the 1-to-1 trigger)'
);
select is(
  (select count(*)::int from conversation_members where conversation_id = (select id from dm2)),
  2, 'that no-op did not create a phantom 3rd conversation_members row on the direct conversation'
);

-- ---------------------------------------------------------------------------
-- Regression: archiving disables sending at the DB layer, not just in the
-- Composer UI (Invariant 0).
-- ---------------------------------------------------------------------------
select throws_like(
  $$ select fn_send_message((select id from dm1), '12000000-0000-0000-0000-000000000001', 'archived-key-1', 'too late, this thread is archived', '{}') $$,
  '%archived%',
  'sending into an already-archived conversation is rejected at the DB layer, not just hidden in the UI'
);

select * from finish();
rollback;
