-- Phase 6 (Messaging/realtime) — DALOLX_IMPLEMENTATION_BLUEPRINT.md §2.
-- Three things happen in this migration:
--   1. Corrects 0007_communication.sql's `messages` columns to match
--      02_DATABASE_SPEC.md §8 exactly ("spec is law, never override spec to
--      match code" — continuation session authority order).
--   2. Closes blueprint §13 finding #8 (DM organizational boundary) with a
--      documented default — see 06_MESSAGING_NOTIFICATION_SPEC.md's addendum
--      for the reasoning. Flagged NEEDS-FOUNDER-CONFIRMATION, not silently
--      finalized; the blueprint itself calls this "low risk either way."
--   3. Replaces the over-broad `messages_edit_own` client UPDATE policy (it
--      allowed rewriting ANY column, including conversation_id, and had no
--      way to enforce "message_edits row inserted before the update") with
--      SECURITY DEFINER functions, matching every other mutation in 0012
--      (Invariant 0 — no sensitive mutation has only a client-writable RLS
--      path).
--   4. Wires Realtime Broadcast authorization (Invariant 7 applied to the
--      transport layer, not just REST) using Supabase's current-recommended
--      approach (broadcast_changes() trigger + RLS on realtime.messages),
--      not the older Postgres Changes/CDC path.

-- ============================================================================
-- 1. Column corrections (02_DATABASE_SPEC.md §8, verbatim)
-- ============================================================================
alter table messages rename column deleted_at to hidden_at;
alter table messages alter column client_message_id type text using client_message_id::text;
alter table messages add column edited_at timestamptz;
-- 02_DATABASE_SPEC.md §8 says `body text not null` — the table was created
-- nullable in 0007. Table is empty pre-Phase-6 so this is safe to tighten
-- directly (no backfill needed).
alter table messages alter column body set default '';
alter table messages alter column body set not null;
comment on column messages.hidden_at is
  'User-facing hide only (06_MESSAGING_NOTIFICATION_SPEC.md §6) — the row and any prior message_edits are retained. Never a hard delete.';
comment on column messages.body is
  'NOT NULL per spec. An attachment-only send passes '''' — validated as body-non-empty OR >=1 attachment inside fn_send_message (this cross-table invariant is not DB-CHECK-enforceable across the messages/message_attachments boundary without a deferred trigger, and isn''t worth one at MVP scale — the same belt-and-suspenders judgment call as itemsMatchSubtotal for quotes).';

-- Guarantees "a conversation always exists once a project does"
-- (18_UI_SCREEN_SPEC.md §6 empty-state rule) and that it's exactly one, ever.
create unique index conversations_one_per_project on conversations(project_id) where type = 'project';

-- Backfill: any project created before this migration (including seed data)
-- gets its conversation now, not just projects created going forward.
insert into conversations (type, project_id)
select 'project', p.id from projects p
on conflict (project_id) where type = 'project' do nothing;

-- ============================================================================
-- 2. fn_is_conversation_member — the single authorization predicate for
--    every messaging table's RLS (Invariant 7).
--
--    Deliberately does NOT delegate 'project' conversations to a
--    materialized conversation_members row. Project access already has one
--    canonical source (organization_members + project_members — the same
--    logic fn_is_project_accessible uses); copying it into a second table
--    via sync triggers would itself be an Invariant-0-style drift risk
--    (00_SYSTEM_INVARIANTS.md §1: "no concept has two authoritative homes").
--    conversation_members stays authoritative ONLY for 'direct' conversations
--    (no other source of truth exists for who's in a DM) and, for 'project'
--    conversations, is used purely as an optional per-user last_read_at
--    row (created lazily by fn_mark_conversation_read on first read) — never
--    as an authorization gate for that conversation type.
--
--    fn_is_project_accessible's own logic is inlined here rather than
--    called directly because that function hardcodes auth.uid() with no
--    parameter — changing its signature would ripple into every other RLS
--    policy in 0013 that already depends on it, which is out of scope for
--    a messaging migration.
-- ============================================================================
create or replace function fn_is_conversation_member(p_conversation_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from conversations c
    where c.id = p_conversation_id
    and (
      (c.type = 'project' and exists (
        select 1 from projects pr
        join organization_members om on om.organization_id = pr.organization_id
        where pr.id = c.project_id and om.user_id = p_user_id
      ))
      or (c.type = 'project' and exists (
        select 1 from project_members pm where pm.project_id = c.project_id and pm.user_id = p_user_id
      ))
      or (c.type = 'direct' and exists (
        select 1 from conversation_members cm where cm.conversation_id = c.id and cm.user_id = p_user_id
      ))
    )
  );
$$;

-- ============================================================================
-- 3. RLS: replace ad hoc conversation_members-only checks with
--    fn_is_conversation_member (uniform across project + direct)
-- ============================================================================
drop policy if exists conversations_read on conversations;
create policy conversations_read on conversations for select
  using (fn_is_conversation_member(id));

-- Project conversations are now created exclusively by the trigger in §4
-- below; direct conversations exclusively by fn_start_direct_conversation
-- in §5 (both SECURITY DEFINER, bypass RLS by design — same pattern as
-- fn_grant_owner bypassing system_owners' policies). No client-facing INSERT
-- path needs to stay open beyond team tooling, so the previous
-- "fn_is_team() or type = 'project'" check — which let ANY authenticated
-- user insert a conversations row for ANY project_id, since the check never
-- verified access to that specific project — is tightened here.
drop policy if exists conversations_insert on conversations;
create policy conversations_insert on conversations for insert with check (fn_is_team());

drop policy if exists conversation_members_read on conversation_members;
create policy conversation_members_read on conversation_members for select
  using (fn_is_conversation_member(conversation_id));
-- conversation_members_write (fn_is_team()) unchanged — kept for team
-- tooling; ordinary membership rows are created by fn_start_direct_
-- conversation / fn_mark_conversation_read below (both SECURITY DEFINER).

drop policy if exists messages_read on messages;
create policy messages_read on messages for select
  using (fn_is_conversation_member(conversation_id));

drop policy if exists messages_insert on messages;
create policy messages_insert on messages for insert
  with check (sender_id = auth.uid() and fn_is_conversation_member(conversation_id));

-- REMOVED (not narrowed): the prior policy let a sender UPDATE any column
-- on their own message, including conversation_id (silent reparenting into
-- a conversation they may not belong to) and body (bypassing the
-- message_edits-first requirement in 06_MESSAGING_NOTIFICATION_SPEC.md §6).
-- Edits/hides now go exclusively through fn_edit_message /
-- fn_hide_own_message / fn_moderate_hide_message (§6 below).
drop policy if exists messages_edit_own on messages;

drop policy if exists message_edits_read on message_edits;
create policy message_edits_read on message_edits for select
  using (exists (
    select 1 from messages m where m.id = message_id and fn_is_conversation_member(m.conversation_id)
  ));
-- No insert policy — written only inside fn_edit_message, in the same
-- transaction as the body update (SECURITY DEFINER, bypasses RLS).

drop policy if exists message_attachments_read on message_attachments;
create policy message_attachments_read on message_attachments for select
  using (exists (
    select 1 from messages m where m.id = message_id and fn_is_conversation_member(m.conversation_id)
  ));
-- message_attachments_insert (sender of the parent message) unchanged.

-- ============================================================================
-- 4. Project-conversation auto-creation
--    (18_UI_SCREEN_SPEC.md §6: "a conversation always exists once a project
--    does" — this is what makes that literally true going forward, not just
--    at backfill time).
-- ============================================================================
create or replace function trg_fn_create_project_conversation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into conversations (type, project_id) values ('project', NEW.id)
  on conflict (project_id) where type = 'project' do nothing;
  return NEW;
end;
$$;
create trigger trg_create_project_conversation
  after insert on projects
  for each row execute function trg_fn_create_project_conversation();

-- ============================================================================
-- 5. Direct conversations — resolves blueprint §13 finding #8 with a
--    provisional default (see 06_MESSAGING_NOTIFICATION_SPEC.md §11
--    addendum for the write-up). Two users may open a DM if:
--      (a) both are team-side (team-internal DMs), OR
--      (b) they share an actual project relationship — either both are
--          assigned to the same project (project_members), or one is a
--          team member assigned to a project and the other is a contact
--          from that project's client org.
--    Never an unscoped "any team member <-> any client in the org" DM.
--    This is the narrowest reading of 06 §4's already-stated MVP line
--    ("...direct messages between users who share a project relationship")
--    — not a new invention — and matches Invariant 3's tenant-isolation
--    spirit more conservatively than the alternative.
-- ============================================================================
create or replace function fn_start_direct_conversation(p_other_user_id uuid, p_actor_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_conversation_id uuid;
  v_eligible boolean;
begin
  if p_other_user_id = p_actor_id then
    raise exception 'cannot start a direct conversation with yourself' using errcode = '23514';
  end if;

  select
    (fn_is_team(p_actor_id) and fn_is_team(p_other_user_id))
    or exists (
      select 1
      from project_members pm_a
      join project_members pm_b on pm_b.project_id = pm_a.project_id
      where pm_a.user_id = p_actor_id and pm_b.user_id = p_other_user_id
    )
    or exists (
      select 1
      from project_members pm
      join projects pr on pr.id = pm.project_id
      join organization_members om on om.organization_id = pr.organization_id
      where (pm.user_id = p_actor_id and om.user_id = p_other_user_id)
         or (pm.user_id = p_other_user_id and om.user_id = p_actor_id)
    )
  into v_eligible;

  if not v_eligible then
    raise exception 'no established project or team relationship between these users (blueprint §13 finding #8)'
      using errcode = '42501';
  end if;

  -- Reuse an existing 1:1 direct conversation between exactly these two
  -- users rather than creating a duplicate thread every time.
  select c.id into v_conversation_id
  from conversations c
  where c.type = 'direct'
    and exists (select 1 from conversation_members cm where cm.conversation_id = c.id and cm.user_id = p_actor_id)
    and exists (select 1 from conversation_members cm where cm.conversation_id = c.id and cm.user_id = p_other_user_id)
    and (select count(*) from conversation_members cm where cm.conversation_id = c.id) = 2
  limit 1;

  if v_conversation_id is not null then
    return v_conversation_id;
  end if;

  insert into conversations (type) values ('direct') returning id into v_conversation_id;
  insert into conversation_members (conversation_id, user_id) values
    (v_conversation_id, p_actor_id), (v_conversation_id, p_other_user_id);

  return v_conversation_id;
end;
$$;

-- ============================================================================
-- 5b. fn_send_message — matches the fn_respond_to_quote shape (explicit
--     p_actor_id, called via the admin client; the messages_insert RLS
--     policy above is kept as a second, redundant layer per Invariant 0,
--     not the route's primary reliance) rather than a raw insert through
--     the user-scoped client, for consistency with every other write
--     endpoint in this codebase. Encapsulates the retried-send-is-a-no-op
--     behavior Invariant 15 requires (03_API_CONTRACTS.md: "409 treated as
--     success").
-- ============================================================================
create or replace function fn_send_message(
  p_conversation_id uuid,
  p_actor_id uuid,
  p_client_message_id text,
  p_body text,
  p_attachment_file_ids uuid[] default '{}'
)
returns messages
language plpgsql security definer set search_path = public as $$
declare
  v_message messages;
  v_file_id uuid;
begin
  if not fn_is_conversation_member(p_conversation_id, p_actor_id) then
    raise exception 'actor is not a member of conversation %', p_conversation_id using errcode = '42501';
  end if;
  if coalesce(btrim(p_body), '') = '' and coalesce(array_length(p_attachment_file_ids, 1), 0) = 0 then
    raise exception 'a message needs a body or at least one attachment' using errcode = '23514';
  end if;

  begin
    insert into messages (conversation_id, sender_id, client_message_id, body)
    values (p_conversation_id, p_actor_id, p_client_message_id, coalesce(p_body, ''))
    returning * into v_message;
  exception when unique_violation then
    -- Invariant 15: a retried send with the same client_message_id resolves
    -- to the row that already exists, not a second row or an error.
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

-- ============================================================================
-- 6. Message edit / hide — SECURITY DEFINER, replacing the removed client
--    UPDATE policy from §3. Explicit p_actor_id param (not auth.uid()),
--    matching fn_deliver_milestone/fn_verify_payment's shape — these run
--    via the admin client after a route-level check, same as every other
--    mutation function in 0012.
-- ============================================================================
create or replace function fn_edit_message(p_message_id uuid, p_actor_id uuid, p_new_body text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_sender_id uuid;
  v_hidden_at timestamptz;
  v_previous_body text;
begin
  select sender_id, hidden_at, body into v_sender_id, v_hidden_at, v_previous_body
  from messages where id = p_message_id for update;

  if v_sender_id is null then
    raise exception 'message % not found', p_message_id using errcode = 'P0002';
  end if;
  if v_sender_id <> p_actor_id then
    raise exception 'only the original sender may edit message %', p_message_id using errcode = '42501';
  end if;
  if v_hidden_at is not null then
    raise exception 'message % is hidden and can no longer be edited', p_message_id using errcode = '23514';
  end if;
  if p_new_body is null or btrim(p_new_body) = '' then
    raise exception 'message body cannot be empty' using errcode = '23514';
  end if;

  -- 06_MESSAGING_NOTIFICATION_SPEC.md §6: edit history inserted BEFORE the
  -- update, in the same transaction, never overwritten.
  insert into message_edits (message_id, previous_body) values (p_message_id, v_previous_body);
  update messages set body = p_new_body, edited_at = now() where id = p_message_id;
end;
$$;

create or replace function fn_hide_own_message(p_message_id uuid, p_actor_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_sender_id uuid;
begin
  select sender_id into v_sender_id from messages where id = p_message_id for update;
  if v_sender_id is null then
    raise exception 'message % not found', p_message_id using errcode = 'P0002';
  end if;
  if v_sender_id <> p_actor_id then
    raise exception 'only the original sender may hide message %', p_message_id using errcode = '42501';
  end if;
  update messages set hidden_at = now() where id = p_message_id and hidden_at is null;
end;
$$;

create or replace function fn_moderate_hide_message(p_message_id uuid, p_actor_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not fn_is_team(p_actor_id) then
    raise exception 'only a team member may moderate a message' using errcode = '42501';
  end if;
  if not exists (select 1 from messages where id = p_message_id) then
    raise exception 'message % not found', p_message_id using errcode = 'P0002';
  end if;
  update messages set hidden_at = now() where id = p_message_id and hidden_at is null;
  -- Caller (route handler) writes the audit event — distinct from
  -- fn_hide_own_message precisely so admin moderation is always logged
  -- (03_API_CONTRACTS.md §9's "audit event for admin deletion" row), while a
  -- user hiding their own message is ordinary product usage, not a security
  -- event.
end;
$$;

-- ============================================================================
-- 7. Mark-as-read — creates the lazy per-user conversation_members row
--    described in §2 (project conversations) or updates last_read_at
--    (direct conversations, where the row already exists from §5).
-- ============================================================================
create or replace function fn_mark_conversation_read(p_conversation_id uuid, p_actor_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not fn_is_conversation_member(p_conversation_id, p_actor_id) then
    raise exception 'not a member of conversation %', p_conversation_id using errcode = '42501';
  end if;
  insert into conversation_members (conversation_id, user_id, last_read_at)
  values (p_conversation_id, p_actor_id, now())
  on conflict (conversation_id, user_id) do update set last_read_at = excluded.last_read_at;
end;
$$;

-- ============================================================================
-- 8. Realtime transport (06_MESSAGING_NOTIFICATION_SPEC.md §1/§2, Invariant 7
--    applied to the realtime path — not just REST). Broadcast via a DB
--    trigger (Supabase's current-recommended approach over the older
--    Postgres Changes/CDC path: better authorization story, scales better).
--    Topic = 'conversation:' || conversation_id.
--
--    OPERATIONAL NOTE (cannot be done from a migration — the `realtime`
--    schema rejects DDL from anything but Supabase's own migrations, and
--    this specific setting lives only in the dashboard): the "Allow public
--    access" toggle in Realtime Settings must be disabled by hand before
--    the RLS policy below is actually enforced, same category of manual,
--    once-per-project step as the owner-bootstrap call. Tracked in
--    docs/runbooks/messaging-realtime-setup.md.
-- ============================================================================

-- Parses 'conversation:<uuid>' topics safely — returns null (never raises)
-- on anything malformed, so a malformed/adversarial topic fails closed via
-- fn_is_conversation_member(null) rather than erroring the policy check.
create or replace function fn_conversation_id_from_topic(p_topic text) returns uuid
language plpgsql immutable as $$
begin
  return substring(p_topic from 14)::uuid;
exception when others then
  return null;
end;
$$;

create or replace function trg_fn_broadcast_message_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform realtime.broadcast_changes(
    'conversation:' || coalesce(NEW.conversation_id, OLD.conversation_id)::text,
    TG_OP, TG_OP, TG_TABLE_NAME, TG_TABLE_SCHEMA, NEW, OLD
  );
  return null;
exception when undefined_function or undefined_table or invalid_schema_name then
  -- The `realtime` schema only exists on an actual Supabase stack (hosted
  -- or `supabase start` locally via Docker) — not on the bare Postgres
  -- instance scripts/local-postgres-only/ verifies migrations against.
  -- Message sends must never hard-fail just because realtime broadcast
  -- isn't available; degrade to "no live broadcast" instead.
  return null;
end;
$$;
create trigger trg_broadcast_message_change
  after insert or update on messages
  for each row execute function trg_fn_broadcast_message_change();

-- Guarded: CREATE POLICY validates the target table immediately (unlike a
-- plpgsql function body), and `realtime.messages` only exists on an actual
-- Supabase stack — never on the bare Postgres instance scripts/local-
-- postgres-only/ verifies the rest of this migration against. Without this
-- guard, applying this migration file there would fail outright and take
-- every later migration and every pgTAP test down with it.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'realtime' and table_name = 'messages') then
    execute $policy$
      create policy "conversation members can receive broadcasts"
      on "realtime"."messages"
      for select
      to authenticated
      using (
        realtime.messages.extension = 'broadcast'
        and realtime.topic() like 'conversation:%'
        and fn_is_conversation_member(fn_conversation_id_from_topic(realtime.topic()))
      )
    $policy$;
  end if;
end $$;
-- No insert policy on realtime.messages: broadcasts are server-triggered
-- only (trg_broadcast_message_change runs SECURITY DEFINER), never sent
-- client-side via channel.send(), so client write authorization on this
-- table is intentionally never granted.

-- ============================================================================
-- 9. profiles visibility gap (blocking for Phase 6, found while building it)
--
--    profiles_self_read (0013) was `id = auth.uid() or fn_is_team()` — that
--    second clause checks whether the READER is team, not whether the ROW
--    belongs to one. Net effect: a client could not see the display
--    name/avatar of the team member(s) assigned to their own project, and
--    two clients in the same org couldn't see each other's names either —
--    a message bubble with no visible sender name. Narrowly extended (not
--    thrown open) to exactly the set of people a user can plausibly already
--    be in a conversation with, which is the same boundary Phase 6 already
--    established elsewhere in this migration.
-- ============================================================================
create or replace function fn_shares_conversation_with(p_other_user_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select
    exists (
      select 1 from project_members pm_a join project_members pm_b using (project_id)
      where pm_a.user_id = auth.uid() and pm_b.user_id = p_other_user_id
    )
    or exists (
      select 1 from project_members pm
      join projects pr on pr.id = pm.project_id
      join organization_members om on om.organization_id = pr.organization_id
      where (pm.user_id = auth.uid() and om.user_id = p_other_user_id)
         or (pm.user_id = p_other_user_id and om.user_id = auth.uid())
    )
    or exists (
      select 1 from organization_members om_a join organization_members om_b using (organization_id)
      where om_a.user_id = auth.uid() and om_b.user_id = p_other_user_id
    )
    or exists (
      select 1 from conversation_members cm_a join conversation_members cm_b using (conversation_id)
      join conversations c on c.id = cm_a.conversation_id
      where c.type = 'direct' and cm_a.user_id = auth.uid() and cm_b.user_id = p_other_user_id
    );
$$;

drop policy if exists profiles_self_read on profiles;
create policy profiles_self_read on profiles for select
  using (id = auth.uid() or fn_is_team() or fn_shares_conversation_with(id));
