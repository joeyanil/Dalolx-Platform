-- pgTAP test: deferred messaging features (Phase 7) —
-- 0026_deferred_messaging_features.sql. Covers the durable pieces only
-- (reactions, threads/replies, search index) — the ephemeral presence/typing
-- Realtime Authorization policies only apply on an actual Supabase stack and
-- are untestable here, same as 0023's own realtime.messages policy (see
-- 0026's header comment).
begin;
select plan(14);

insert into auth.users (id, email) values
  ('13000000-0000-0000-0000-000000000001','client_d1@test'),
  ('13000000-0000-0000-0000-000000000002','team_d1@test'),
  ('13000000-0000-0000-0000-000000000003','client_e1@test');

insert into organizations (id, name, kind) values
  ('13000000-0000-0000-0000-0000000000a1','Org D','client'),
  ('13000000-0000-0000-0000-0000000000a2','Org E','client');
insert into organization_members (organization_id, user_id, org_role) values
  ('13000000-0000-0000-0000-0000000000a1','13000000-0000-0000-0000-000000000001','org_admin'),
  ('13000000-0000-0000-0000-0000000000a2','13000000-0000-0000-0000-000000000003','org_admin');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('13000000-0000-0000-0000-0000000000b1','13000000-0000-0000-0000-0000000000a1','Project D','submitted','fixed_project','build_and_handoff'),
  ('13000000-0000-0000-0000-0000000000b2','13000000-0000-0000-0000-0000000000a2','Project E','submitted','fixed_project','build_and_handoff');
insert into project_members (project_id, user_id, role_on_project) values
  ('13000000-0000-0000-0000-0000000000b1','13000000-0000-0000-0000-000000000002','lead');

-- ---------------------------------------------------------------------------
-- Reactions
-- ---------------------------------------------------------------------------
create temporary table root_msg as
  select (fn_send_message(
    (select id from conversations where project_id = '13000000-0000-0000-0000-0000000000b1'),
    '13000000-0000-0000-0000-000000000002', 'root-key-1', 'hello from the lead', '{}'
  )).id as id;
-- Temp tables are owned by whichever role created them (here, the pgTAP
-- session's own login role) — a later `set session authorization
-- authenticated` below does NOT inherit that ownership, so without this
-- grant the very next SELECT against root_msg as `authenticated` fails with
-- "permission denied for table root_msg", masking the RLS behavior this
-- test actually exists to verify.
grant select on root_msg to authenticated;

select is(
  (select fn_toggle_reaction((select id from root_msg), '13000000-0000-0000-0000-000000000001', '👍')),
  true, 'a participant reacting for the first time adds the reaction'
);
select is(
  (select count(*)::int from message_reactions where message_id = (select id from root_msg)),
  1, 'exactly one reaction row exists after adding'
);
select is(
  (select fn_toggle_reaction((select id from root_msg), '13000000-0000-0000-0000-000000000001', '👍')),
  false, 'reacting again with the same emoji removes it (toggle)'
);
select is(
  (select count(*)::int from message_reactions where message_id = (select id from root_msg)),
  0, 'the reaction row is gone after toggling off'
);
select throws_like(
  $$ select fn_toggle_reaction(
       (select id from root_msg), '13000000-0000-0000-0000-000000000003', '👍'
     ) $$,
  '%not a member%',
  'an unrelated Org E client cannot react to a Project D message'
);

-- Re-add one reaction so the RLS-visibility check below has a real row to
-- (fail to) see.
select fn_toggle_reaction((select id from root_msg), '13000000-0000-0000-0000-000000000001', '👍');

set session authorization authenticated;
select set_config('app.current_user_id', '13000000-0000-0000-0000-000000000003', false);
select is(
  (select count(*)::int from message_reactions where message_id = (select id from root_msg)),
  0, 'an unrelated Org E client sees zero reactions on a message they cannot access (RLS, not just app logic)'
);
reset session authorization;

-- ---------------------------------------------------------------------------
-- Threads / replies
-- ---------------------------------------------------------------------------
create temporary table reply_msg as
  select (fn_send_message(
    (select id from conversations where project_id = '13000000-0000-0000-0000-0000000000b1'),
    '13000000-0000-0000-0000-000000000001', 'reply-key-1', 'replying to the lead',
    '{}', (select id from root_msg)
  )).id as id;
select is(
  (select parent_message_id from messages where id = (select id from reply_msg)),
  (select id from root_msg),
  'a reply is stored with parent_message_id pointing at the root message'
);
select throws_like(
  $$ select fn_send_message(
       (select id from conversations where project_id = '13000000-0000-0000-0000-0000000000b2'),
       '13000000-0000-0000-0000-000000000003', 'cross-conv-reply-1', 'trying to reply across conversations',
       '{}', (select id from root_msg)
     ) $$,
  '%must stay within its parent message''s conversation%',
  'a reply cannot point at a parent message from a different conversation'
);
select throws_like(
  $$ select fn_send_message(
       (select id from conversations where project_id = '13000000-0000-0000-0000-0000000000b1'),
       '13000000-0000-0000-0000-000000000002', 'nonexistent-parent-1', 'replying to nothing',
       '{}', '13000000-0000-0000-0000-00000000dead'
     ) $$,
  '%parent message%does not exist%',
  'a reply cannot point at a parent message that does not exist'
);
select is(
  (select count(*)::int from messages where parent_message_id = (select id from root_msg)),
  1, 'exactly one reply is attached to the root message'
);

-- fn_send_message's own trigger-level safeguard also covers a raw UPDATE
-- trying to re-parent a message across conversations after the fact.
create temporary table other_proj_msg as
  select (fn_send_message(
    (select id from conversations where project_id = '13000000-0000-0000-0000-0000000000b2'),
    '13000000-0000-0000-0000-000000000003', 'other-proj-key-1', 'unrelated message', '{}'
  )).id as id;
select throws_like(
  $$ update messages set parent_message_id = (select id from root_msg)
     where id = (select id from other_proj_msg) $$,
  '%must stay within its parent message''s conversation%',
  'the same-conversation reply rule is enforced on UPDATE too, not just INSERT'
);

-- ---------------------------------------------------------------------------
-- Search
-- ---------------------------------------------------------------------------
select is(
  (select body_tsv is not null from messages where id = (select id from root_msg)),
  true, 'body_tsv is populated automatically as a generated column'
);
select is(
  (select count(*)::int from messages
   where conversation_id = (select id from conversations where project_id = '13000000-0000-0000-0000-0000000000b1')
     and body_tsv @@ websearch_to_tsquery('english', 'hello lead')),
  1, 'full text search finds the root message by its body content'
);
set session authorization authenticated;
select set_config('app.current_user_id', '13000000-0000-0000-0000-000000000003', false);
select is(
  (select count(*)::int from messages
   where body_tsv @@ websearch_to_tsquery('english', 'hello lead')),
  0, 'search results are filtered by the same messages_read RLS as any other query — an unrelated client finds nothing'
);
reset session authorization;

select * from finish();
rollback;
