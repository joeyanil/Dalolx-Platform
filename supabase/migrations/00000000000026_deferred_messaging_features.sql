-- Founder decision #3, 2026-09-12: all six previously-deferred messaging
-- features approved. Design/reconciliation summary (kept here per repo
-- convention rather than a standalone doc):
--
-- DURABLE state (Postgres remains sole source of truth, Invariant 15/16):
--   - reactions:   new `message_reactions` extension table (Master Spec
--                  §6.7 [CONFIRMED]: "nullable extension table, not a column
--                  on messages"), own RLS, fn_toggle_reaction(), broadcasts
--                  on the EXISTING `conversation:<id>` message channel.
--   - threads:     `messages.parent_message_id` (self-FK, nullable) — a
--                  flat reply-reference (Telegram/Slack "reply to", not a
--                  nested comment tree), validated same-conversation by
--                  trigger. No RLS change: a reply is an ordinary `messages`
--                  row, already fully covered by messages_read/messages_insert.
--   - search:      generated `body_tsv` tsvector column + GIN index.
--                  Deliberately NO new function/route-level authorization —
--                  a full text query issued through the user-scoped client
--                  is filtered by the existing messages_read RLS exactly
--                  like any other SELECT, so there is exactly one
--                  authorization surface for "which messages can this user
--                  see," not two that could drift.
--   - read receipts: no schema change. conversation_members_read (0013)
--                  already lets any member see EVERY member's row for a
--                  shared conversation (verified by reading the policy, not
--                  assumed) — `last_read_at` for other participants was
--                  already queryable, just never fetched by the app layer.
--                  Fixed at the application layer (get-conversation-header),
--                  not here.
--
-- EPHEMERAL state (typing, presence) — never written to Postgres, never
-- treated as authoritative by any client code:
--   - Deliberately NOT built on the existing `conversation:<id>` broadcast
--     channel. That channel has (by design, 0023) no client-side INSERT
--     grant — broadcasts are server-triggered only. Adding a client-send
--     grant there so clients could broadcast "typing" would ALSO let any
--     conversation member broadcast an event literally named 'INSERT'/
--     'UPDATE' with a forged `payload.record`, which useConversation.ts's
--     handler currently merges into rendered state without re-verifying
--     against Postgres first — i.e. it would let one member spoof a fake
--     message into every other member's UI for up to the 20s gap-fill
--     window. Realtime Authorization is granted per topic+extension, not
--     per broadcast event name, so there is no narrower way to allow
--     "typing" sends on that same topic without also allowing that.
--   - Instead: a SEPARATE topic, `presence:<conversation_id>`, carries both
--     ephemeral signal types (`broadcast` for typing, `presence` for
--     online/offline). Same fn_is_conversation_member authorization, same
--     guarded "does the realtime schema exist" pattern as 0023, but
--     entirely disjoint from the message-delivery topic — a forged event on
--     this topic can at worst show a wrong "X is typing"/"X is online" hint
--     for a moment; it can never be merged into message state because no
--     client code reads message data from this topic at all.
--   - NOTE this is the one part of this migration not exercised by pgTAP:
--     like 0023's own `realtime.messages` policy, this only applies on an
--     actual Supabase stack (guarded no-op on bare Postgres, which is what
--     both pgTAP here and scripts/local-postgres-only/ run against) and
--     Realtime Authorization's exact policy-evaluation granularity should
--     be re-confirmed against current Supabase docs/a real project before
--     shipping — this is reasoned from 0023's already-working pattern, not
--     independently executed against a live Realtime instance.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Reactions
-- ----------------------------------------------------------------------------
create table message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 8),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);
create index idx_message_reactions_message on message_reactions(message_id);

alter table message_reactions enable row level security;
alter table message_reactions force row level security;

-- Read visibility mirrors messages_read exactly (same predicate, same
-- table-join shape) — anyone who can see the message can see its reactions.
create policy message_reactions_read on message_reactions for select
  using (exists (
    select 1 from messages m where m.id = message_id and fn_is_conversation_member(m.conversation_id)
  ));

-- Defense-in-depth backup behind fn_toggle_reaction (Invariant 0), same
-- relationship messages_insert has to fn_send_message: a genuine
-- participant (fn_is_conversation_participant — no moderation bypass) may
-- add their own reaction; a moderation-visibility-only viewer may not,
-- exactly mirroring "read access never implies send access" from 0024 §4b.
create policy message_reactions_insert on message_reactions for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from messages m where m.id = message_id and fn_is_conversation_participant(m.conversation_id, auth.uid())
    )
  );
create policy message_reactions_delete on message_reactions for delete
  using (user_id = auth.uid());

create or replace function fn_toggle_reaction(p_message_id uuid, p_actor_id uuid, p_emoji text)
returns boolean -- true if the reaction now exists (added), false if removed
language plpgsql security definer set search_path = public as $$
declare
  v_conversation_id uuid;
begin
  select conversation_id into v_conversation_id from messages where id = p_message_id;
  if v_conversation_id is null then
    raise exception 'message % not found', p_message_id using errcode = 'P0002';
  end if;
  if not fn_is_conversation_participant(v_conversation_id, p_actor_id) then
    raise exception 'actor is not a member of conversation %', v_conversation_id using errcode = '42501';
  end if;
  if p_emoji is null or char_length(p_emoji) = 0 or char_length(p_emoji) > 8 then
    raise exception 'invalid emoji' using errcode = '23514';
  end if;

  if exists (select 1 from message_reactions where message_id = p_message_id and user_id = p_actor_id and emoji = p_emoji) then
    delete from message_reactions where message_id = p_message_id and user_id = p_actor_id and emoji = p_emoji;
    return false;
  end if;

  insert into message_reactions (message_id, user_id, emoji) values (p_message_id, p_actor_id, p_emoji);
  return true;
end;
$$;

-- Broadcasts on the EXISTING conversation:<id> topic (derived via a join,
-- since message_reactions has no conversation_id of its own) — reuses the
-- same authorized channel every subscribed client already has open for
-- messages, per "no parallel channel topology."
--
-- Event name is 'reaction_' || TG_OP (e.g. 'reaction_INSERT'), deliberately
-- NOT bare TG_OP like trg_fn_broadcast_message_change (0023) uses: that
-- trigger's client-side handler in useConversation.ts is keyed by event
-- name only ("INSERT"/"UPDATE") and blindly merges payload.record into the
-- messages array. Reusing bare "INSERT" here would mean a reaction being
-- added broadcasts an event literally indistinguishable, on the same topic,
-- from a new message — the client would try to render a message_reactions
-- row (no `body`/`conversation_id`) as if it were a message. The distinct
-- prefix is what makes sharing this topic with the messages trigger safe.
create or replace function trg_fn_broadcast_reaction_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_conversation_id uuid;
begin
  select conversation_id into v_conversation_id from messages where id = coalesce(NEW.message_id, OLD.message_id);
  if v_conversation_id is null then
    return null;
  end if;
  perform realtime.broadcast_changes(
    'conversation:' || v_conversation_id::text,
    'reaction_' || TG_OP, TG_OP, TG_TABLE_NAME, TG_TABLE_SCHEMA, NEW, OLD
  );
  return null;
exception when undefined_function or undefined_table or invalid_schema_name then
  return null; -- same bare-Postgres degrade-gracefully guard as 0023 §8
end;
$$;
create trigger trg_broadcast_reaction_change
  after insert or delete on message_reactions
  for each row execute function trg_fn_broadcast_reaction_change();

-- ----------------------------------------------------------------------------
-- 2. Threads / replies — flat reply-reference, no RLS change needed.
-- ----------------------------------------------------------------------------
alter table messages add column parent_message_id uuid references messages(id);
create index idx_messages_parent on messages(parent_message_id) where parent_message_id is not null;

create or replace function trg_fn_validate_reply_same_conversation() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_parent_conversation_id uuid;
begin
  if NEW.parent_message_id is null then
    return NEW;
  end if;
  if NEW.parent_message_id = NEW.id then
    raise exception 'a message cannot reply to itself' using errcode = '23514';
  end if;
  select conversation_id into v_parent_conversation_id from messages where id = NEW.parent_message_id;
  if v_parent_conversation_id is null then
    raise exception 'parent message % does not exist', NEW.parent_message_id using errcode = '23503';
  end if;
  if v_parent_conversation_id <> NEW.conversation_id then
    raise exception 'a reply must stay within its parent message''s conversation' using errcode = '23514';
  end if;
  return NEW;
end;
$$;
create trigger trg_validate_reply_same_conversation
  before insert or update on messages
  for each row execute function trg_fn_validate_reply_same_conversation();

-- fn_send_message: additive parameter only (trailing, defaulted) — every
-- existing named-argument callsite (the messages POST route, both test
-- files) is unaffected. Body otherwise copied verbatim from 0024.
--
-- IMPORTANT: `create or replace function` only replaces a function whose
-- argument TYPE LIST matches exactly — Postgres treats a changed argument
-- count/types as a distinct overload, not a replacement. Adding
-- p_parent_message_id here means the OLD 5-argument signature would
-- otherwise keep existing as a live, separately-callable, still-
-- default-PUBLIC-executable overload alongside this one — a duplicate
-- attack surface with the same shape as the vulnerability 0028 closes, and
-- confusing dead code even ignoring that. Dropped explicitly so exactly one
-- fn_send_message exists after this migration.
drop function if exists fn_send_message(uuid, uuid, text, text, uuid[]);

create or replace function fn_send_message(
  p_conversation_id uuid,
  p_actor_id uuid,
  p_client_message_id text,
  p_body text,
  p_attachment_file_ids uuid[] default '{}',
  p_parent_message_id uuid default null
)
returns messages
language plpgsql security definer set search_path = public as $$
declare
  v_message messages;
  v_file_id uuid;
  v_conversation_type text;
  v_other_member uuid;
begin
  if not fn_is_conversation_participant(p_conversation_id, p_actor_id) then
    insert into security_events (user_id, event_type, metadata) values
      (p_actor_id, 'messaging.unauthorized_send_attempt', jsonb_build_object('conversation_id', p_conversation_id));
    raise exception 'actor is not a member of conversation %', p_conversation_id using errcode = '42501';
  end if;

  if exists (select 1 from conversations where id = p_conversation_id and archived_at is not null) then
    raise exception 'this conversation has been archived and no longer accepts new messages' using errcode = '23514';
  end if;

  select type into v_conversation_type from conversations where id = p_conversation_id;
  if v_conversation_type = 'direct' then
    select user_id into v_other_member from conversation_members
    where conversation_id = p_conversation_id and user_id <> p_actor_id limit 1;
    if v_other_member is not null and fn_is_blocked(p_actor_id, v_other_member) then
      raise exception 'cannot send — one of you has blocked the other' using errcode = '42501';
    end if;
  end if;

  perform fn_check_message_rate_limit(p_actor_id);

  if coalesce(btrim(p_body), '') = '' and coalesce(array_length(p_attachment_file_ids, 1), 0) = 0 then
    raise exception 'a message needs a body or at least one attachment' using errcode = '23514';
  end if;
  if length(p_body) > 8000 then
    raise exception 'message body exceeds the maximum length (system_settings.messaging.max_message_body_length)' using errcode = '23514';
  end if;

  begin
    insert into messages (conversation_id, sender_id, client_message_id, body, parent_message_id)
    values (p_conversation_id, p_actor_id, p_client_message_id, coalesce(p_body, ''), p_parent_message_id)
    returning * into v_message;
  exception when unique_violation then
    select * into v_message from messages
    where conversation_id = p_conversation_id and sender_id = p_actor_id and client_message_id = p_client_message_id;
    return v_message;
  end;

  if p_attachment_file_ids is not null then
    foreach v_file_id in array p_attachment_file_ids loop
      if not exists (
        select 1 from files
        where id = v_file_id and uploaded_by = p_actor_id
          and category = 'message_attachment' and lifecycle_state = 'active'
      ) then
        raise exception 'attachment % is not an active message_attachment uploaded by this user', v_file_id using errcode = '42501';
      end if;
      insert into message_attachments (message_id, file_id) values (v_message.id, v_file_id);
    end loop;
  end if;

  return v_message;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Search — generated column + index only. Authorization is deliberately
-- just messages_read RLS (see header comment); no new function/route-level
-- gate to keep exactly one authorization surface for message visibility.
-- ----------------------------------------------------------------------------
alter table messages add column body_tsv tsvector generated always as (to_tsvector('english', body)) stored;
create index idx_messages_body_tsv on messages using gin(body_tsv);

-- ----------------------------------------------------------------------------
-- 4. Ephemeral transport: typing + presence on a dedicated, disjoint topic.
-- Same guard as 0023 §8 (bare-Postgres-safe no-op).
-- ----------------------------------------------------------------------------
create or replace function fn_conversation_id_from_presence_topic(p_topic text) returns uuid
language plpgsql immutable as $$
begin
  return substring(p_topic from 10)::uuid; -- 'presence:' is 9 chars
exception when others then
  return null;
end;
$$;

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'realtime' and table_name = 'messages') then
    execute $policy$
      create policy "conversation members can receive ephemeral signals"
      on "realtime"."messages"
      for select
      to authenticated
      using (
        realtime.messages.extension in ('broadcast', 'presence')
        and realtime.topic() like 'presence:%'
        and fn_is_conversation_member(fn_conversation_id_from_presence_topic(realtime.topic()))
      )
    $policy$;
    execute $policy$
      create policy "conversation members can send ephemeral signals"
      on "realtime"."messages"
      for insert
      to authenticated
      with check (
        realtime.messages.extension in ('broadcast', 'presence')
        and realtime.topic() like 'presence:%'
        and fn_is_conversation_member(fn_conversation_id_from_presence_topic(realtime.topic()))
      )
    $policy$;
  end if;
end $$;
