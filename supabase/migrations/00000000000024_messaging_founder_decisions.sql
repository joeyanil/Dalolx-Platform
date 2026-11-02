-- Reconciles 0023's messaging implementation against the founder-decision
-- document received 2026-09-10 (uploaded as "DALOLX_SECURITY_HTTP_HARDENING_
-- ARCHITECTURE.md" — NOTE: it is not that document; see the accompanying
-- chat message for the full conflict/assumption breakdown). Every section
-- below is tagged with where its answer came from:
--   [FOUNDER]  — the 2026-09-10 document, explicit
--   [ARCH]     — an existing, already-checked-in architecture doc, used
--                because it already answered something the founder document
--                didn't address or actively conflicted with
--   [ASSUMPTION] — neither answers it; a judgment call, called out inline

-- ============================================================================
-- 1. DM eligibility, rewritten [FOUNDER + ARCH]
--
--    [FOUNDER]: Client <-> Developer only (not team-internal, not two
--    clients), strictly 1:1, no self-messaging, centralized.
--    [ASSUMPTION]: "Developer" has no matching row in `roles` (seeded roles
--    are founder/admin/project_manager/engineer/designer/client — see
--    0014_seed_data.sql). Mapped to fn_is_team() (any team-side role), not
--    narrowed to the 'engineer' role specifically, because restricting
--    client contact to literally only engineers would block PMs/founders
--    from messaging clients, which the founder document's own examples
--    ("a Developer can message a Client") don't read as intending to do.
--    If "Developer" was meant literally as its own role, this is a
--    one-line swap of the fn_is_team() calls below for a role-key check —
--    flagged for confirmation, not silently finalized either way.
--    [ARCH]: the founder document doesn't mention project scoping at all;
--    06_MESSAGING_NOTIFICATION_SPEC.md §4 already answers this ("...direct
--    messages between users who share a project relationship") and isn't
--    contradicted, just not restated, so it's kept — a client can start a
--    thread with a developer they share a project with, not any developer
--    on the platform.
--
--    This REPLACES 0023's default (which also allowed team-internal DMs
--    and same-org client-to-client DMs) — those two paths are removed.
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

  if fn_is_blocked(p_actor_id, p_other_user_id) then
    insert into security_events (user_id, event_type, metadata) values
      (p_actor_id, 'messaging.dm_blocked_attempt', jsonb_build_object('other_user_id', p_other_user_id));
    raise exception 'cannot start a conversation — one of you has blocked the other' using errcode = '42501';
  end if;

  select
    (fn_is_team(p_actor_id) and not fn_is_team(p_other_user_id) and exists (
      select 1 from project_members pm
      join projects pr on pr.id = pm.project_id
      join organization_members om on om.organization_id = pr.organization_id
      where pm.user_id = p_actor_id and om.user_id = p_other_user_id
    ))
    or (fn_is_team(p_other_user_id) and not fn_is_team(p_actor_id) and exists (
      select 1 from project_members pm
      join projects pr on pr.id = pm.project_id
      join organization_members om on om.organization_id = pr.organization_id
      where pm.user_id = p_other_user_id and om.user_id = p_actor_id
    ))
  into v_eligible;

  if not v_eligible then
    insert into security_events (user_id, event_type, metadata) values
      (p_actor_id, 'messaging.dm_eligibility_denied', jsonb_build_object('other_user_id', p_other_user_id));
    raise exception 'DM eligibility requires a Client<->Developer pair sharing a project (founder decision, 2026-09-10)'
      using errcode = '42501';
  end if;

  select c.id into v_conversation_id
  from conversations c
  where c.type = 'direct'
    and exists (select 1 from conversation_members cm where cm.conversation_id = c.id and cm.user_id = p_actor_id)
    and exists (select 1 from conversation_members cm where cm.conversation_id = c.id and cm.user_id = p_other_user_id)
    and (select count(*) from conversation_members cm where cm.conversation_id = c.id) = 2
  limit 1;

  if v_conversation_id is not null then
    -- Rejoin semantics (§4 below): starting a DM with someone you'd left
    -- un-hides it for you again rather than erroring or duplicating.
    update conversation_members set left_at = null
    where conversation_id = v_conversation_id and user_id = p_actor_id;
    return v_conversation_id;
  end if;

  insert into conversations (type) values ('direct') returning id into v_conversation_id;
  insert into conversation_members (conversation_id, user_id) values
    (v_conversation_id, p_actor_id), (v_conversation_id, p_other_user_id);

  return v_conversation_id;
end;
$$;

-- Hard safeguard for "strictly 1-to-1, no group conversations" [FOUNDER] —
-- independent of fn_start_direct_conversation's own logic, so a future bug
-- or the still-open fn_is_team()-gated conversation_members_write policy
-- (0013) can't silently produce a 3-person "direct" thread.
create or replace function trg_fn_enforce_direct_conversation_size() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select type from conversations where id = NEW.conversation_id) = 'direct'
     and (select count(*) from conversation_members where conversation_id = NEW.conversation_id) >= 2
  then
    raise exception 'direct conversations are strictly 1-to-1 (founder decision, 2026-09-10)' using errcode = '23514';
  end if;
  return NEW;
end;
$$;
create trigger trg_enforce_direct_conversation_size
  before insert on conversation_members
  for each row execute function trg_fn_enforce_direct_conversation_size();

-- ============================================================================
-- 2. Message size — centralized + configurable [FOUNDER]
--    8000 already matched the provisional default (src/validation/
--    messaging.ts), so the enforced number isn't changing. What's new: a
--    system_settings row so the value is inspectable/governable in the same
--    place as every other product knob, matching the rate_limit.* pattern.
--    NOTE: the Zod constant remains the actual enforcement point — reading
--    this key live on every request would mean a settings round-trip per
--    message send; that's a reasonable future change (a small settings
--    cache), not built here to avoid a half-implemented caching layer for
--    one value. If this key and the code constant ever diverge, the code
--    constant is what's actually enforced until that's built.
-- ============================================================================
insert into system_settings (key, value, is_sensitive) values
  ('messaging.max_message_body_length', '8000', false)
on conflict (key) do nothing;

-- ============================================================================
-- 3. Conversation lifecycle: leave/rejoin/archive [FOUNDER]
--
--    [ASSUMPTION] scoped to type='direct' only. Project conversations'
--    membership is entirely derived from project access (fn_is_
--    conversation_member, 0023) — there's no independent "membership" state
--    on a project thread to leave, and "leaving" your own project's chat
--    while still assigned to the project isn't a real product state.
--    "Archive" similarly only makes product sense for a 1:1 thread here.
--
--    Leaving/archiving never affects fn_is_conversation_member (§ below
--    still returns true) — per the founder document, history and access
--    are preserved, only default-list visibility changes. That's enforced
--    at the query layer (GET /api/conversations), not RLS.
-- ============================================================================
alter table conversation_members add column left_at timestamptz;
alter table conversations add column archived_at timestamptz;
alter table conversations add column archived_by uuid references auth.users(id);

create or replace function fn_leave_conversation(p_conversation_id uuid, p_actor_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if (select type from conversations where id = p_conversation_id) is distinct from 'direct' then
    raise exception 'only direct conversations can be left' using errcode = '23514';
  end if;
  update conversation_members set left_at = now()
  where conversation_id = p_conversation_id and user_id = p_actor_id;
  if not found then
    raise exception 'not a member of conversation %', p_conversation_id using errcode = '42501';
  end if;
end;
$$;

create or replace function fn_rejoin_conversation(p_conversation_id uuid, p_actor_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update conversation_members set left_at = null
  where conversation_id = p_conversation_id and user_id = p_actor_id;
  if not found then
    raise exception 'no prior membership to rejoin on conversation %', p_conversation_id using errcode = '42501';
  end if;
end;
$$;

-- "Only the Developer role may archive" [FOUNDER] — same fn_is_team()
-- mapping as §1.
create or replace function fn_archive_conversation(p_conversation_id uuid, p_actor_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not fn_is_team(p_actor_id) then
    raise exception 'only a Developer/team member may archive a conversation' using errcode = '42501';
  end if;
  if (select type from conversations where id = p_conversation_id) is distinct from 'direct' then
    raise exception 'only direct conversations can be archived' using errcode = '23514';
  end if;
  update conversations set archived_at = now(), archived_by = p_actor_id
  where id = p_conversation_id and archived_at is null;
  if not found then
    raise exception 'conversation % not found or already archived', p_conversation_id using errcode = 'P0002';
  end if;
  insert into security_events (user_id, event_type, metadata) values
    (p_actor_id, 'messaging.conversation_archived', jsonb_build_object('conversation_id', p_conversation_id));
end;
$$;

-- ============================================================================
-- 4. Privileged/security participant removal [FOUNDER]
--    "retain the ability for privileged/admin/security handling to
--    terminate or remove a participant when required for moderation/
--    account/security reasons" — distinct from ordinary leave (self-
--    service, no permission check) and from archive (Developer, product
--    action). This is the security/incident-response path: requires the
--    'moderate_messages' permission (§6) and is always logged.
-- ============================================================================
create or replace function fn_security_remove_participant(p_conversation_id uuid, p_target_user_id uuid, p_actor_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not fn_has_permission('moderate_messages', p_actor_id) then
    raise exception 'requires moderate_messages permission' using errcode = '42501';
  end if;
  update conversation_members set left_at = now()
  where conversation_id = p_conversation_id and user_id = p_target_user_id;
  insert into security_events (user_id, event_type, metadata) values
    (p_actor_id, 'messaging.security_participant_removed',
     jsonb_build_object('conversation_id', p_conversation_id, 'target_user_id', p_target_user_id, 'reason', p_reason));
end;
$$;

-- ============================================================================
-- 4b. fn_moderate_hide_message now also logs a security_events row directly
--    (not just the audit_logs entry the DELETE route already writes) —
--    "moderation/security actions" is explicitly one of the founder
--    document's own examples of what belongs in security-event logging,
--    and doing it inside the function means it fires for every caller, not
--    just the one route that currently exists.
-- ============================================================================
-- Narrowed from a blanket fn_is_team() (0023) — that let literally any
-- engineer/designer moderate any message anywhere, including conversations
-- they have no relationship to and couldn't otherwise even read, which
-- undercuts the same narrow-visibility design 0023 built everywhere else
-- and is broader than the founder's "explicit authorization... ordinary
-- users must not receive this visibility" language. Now: a team member who
-- is a genuine participant in THIS conversation (e.g. the project's
-- assigned developer moderating their own project's chat), OR anyone
-- holding moderate_messages (admin/PM, oversight anywhere) — never an
-- unrelated engineer with neither.
create or replace function fn_moderate_hide_message(p_message_id uuid, p_actor_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_conversation_id uuid;
begin
  select conversation_id into v_conversation_id from messages where id = p_message_id;
  if v_conversation_id is null then
    raise exception 'message % not found', p_message_id using errcode = 'P0002';
  end if;
  if not (
    (fn_is_team(p_actor_id) and fn_is_conversation_participant(v_conversation_id, p_actor_id))
    or fn_has_permission('moderate_messages', p_actor_id)
  ) then
    raise exception 'only a team participant in this conversation, or an authorized moderator, may moderate a message' using errcode = '42501';
  end if;
  update messages set hidden_at = now() where id = p_message_id and hidden_at is null;
  insert into security_events (user_id, event_type, metadata) values
    (p_actor_id, 'messaging.message_moderated_hide', jsonb_build_object('message_id', p_message_id));
end;
$$;

-- ============================================================================
-- 5. Blocking [FOUNDER] — centralized: one table, one predicate
--    (fn_is_blocked), consumed everywhere eligibility/sending is decided,
--    not reimplemented per route.
-- ============================================================================
create table blocked_users (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table blocked_users enable row level security; alter table blocked_users force row level security;
-- A block list is only ever visible to the person who made it — not even
-- fn_is_team(), since "who has blocked whom" is itself sensitive.
create policy blocked_users_owner_read on blocked_users for select using (blocker_id = auth.uid());
-- No direct insert/update/delete policy: only fn_block_user/fn_unblock_user
-- (SECURITY DEFINER) write this table, so the eligibility check in §1 can't
-- be bypassed by inserting a block asymmetrically or unblocking without
-- going through the one code path that's actually tested.

create or replace function fn_is_blocked(p_user_a uuid, p_user_b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from blocked_users
    where (blocker_id = p_user_a and blocked_id = p_user_b)
       or (blocker_id = p_user_b and blocked_id = p_user_a)
  );
$$;

create or replace function fn_block_user(p_actor_id uuid, p_target_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_actor_id = p_target_id then
    raise exception 'cannot block yourself' using errcode = '23514';
  end if;
  insert into blocked_users (blocker_id, blocked_id) values (p_actor_id, p_target_id)
  on conflict (blocker_id, blocked_id) do nothing;
end;
$$;

create or replace function fn_unblock_user(p_actor_id uuid, p_target_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from blocked_users where blocker_id = p_actor_id and blocked_id = p_target_id;
end;
$$;

-- Real participant, not just "can view for oversight" — fn_is_conversation_
-- member (redefined in §8 below to also grant moderate_messages holders
-- read access) is deliberately NOT what gates sending. Without this
-- distinction, folding the moderation permission into the one shared
-- predicate would have let any admin/project_manager silently send
-- messages into a private Client<->Developer thread they have no natural
-- part in — full visibility for oversight was never meant to include
-- impersonating a participant. Caught in review before this shipped.
create or replace function fn_is_conversation_participant(p_conversation_id uuid, p_user_id uuid)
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

-- fn_send_message: apply blocking to existing direct-conversation threads
-- too, not just new-conversation creation ("must affect DM eligibility and
-- messaging behavior consistently" [FOUNDER]), plus the rate limiter (§7)
-- and the DB-layer body-length ceiling that now mirrors system_settings.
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
  v_conversation_type text;
  v_other_member uuid;
begin
  if not fn_is_conversation_participant(p_conversation_id, p_actor_id) then
    insert into security_events (user_id, event_type, metadata) values
      (p_actor_id, 'messaging.unauthorized_send_attempt', jsonb_build_object('conversation_id', p_conversation_id));
    raise exception 'actor is not a member of conversation %', p_conversation_id using errcode = '42501';
  end if;

  -- Invariant 0: the Composer disables itself on an archived conversation,
  -- but that's UX, not enforcement — without this check, sending into an
  -- archived thread was only ever a client-side suggestion.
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
    insert into messages (conversation_id, sender_id, client_message_id, body)
    values (p_conversation_id, p_actor_id, p_client_message_id, coalesce(p_body, ''))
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

-- ============================================================================
-- 6. Reporting [FOUNDER] — "handled as moderation/security workflows
--    rather than simply deleting the reported content": the reported
--    message is untouched by fn_report_message; a moderator decides
--    separately (typically via fn_moderate_hide_message, unchanged).
-- ============================================================================
create table message_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references messages(id) on delete cascade,
  reporter_id uuid not null references auth.users(id),
  reason text not null,
  details text,
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id)
);
alter table message_reports enable row level security; alter table message_reports force row level security;
create policy message_reports_reporter_read on message_reports for select
  using (reporter_id = auth.uid() or fn_has_permission('moderate_messages'));
create policy message_reports_moderator_update on message_reports for update
  using (fn_has_permission('moderate_messages')) with check (fn_has_permission('moderate_messages'));
-- No direct insert policy — only fn_report_message writes this table, so a
-- report is always tied to real conversation access (checked inside the
-- function) and always produces a security_events entry alongside it.

create or replace function fn_report_message(p_message_id uuid, p_reporter_id uuid, p_reason text, p_details text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_conversation_id uuid;
  v_report_id uuid;
begin
  select conversation_id into v_conversation_id from messages where id = p_message_id;
  if v_conversation_id is null then
    raise exception 'message % not found', p_message_id using errcode = 'P0002';
  end if;
  if not fn_is_conversation_member(v_conversation_id, p_reporter_id) then
    raise exception 'cannot report a message from a conversation you are not part of' using errcode = '42501';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'a report reason is required' using errcode = '23514';
  end if;

  insert into message_reports (message_id, reporter_id, reason, details)
  values (p_message_id, p_reporter_id, p_reason, p_details)
  returning id into v_report_id;

  insert into security_events (user_id, event_type, metadata) values
    (p_reporter_id, 'messaging.message_reported', jsonb_build_object('message_id', p_message_id, 'report_id', v_report_id, 'reason', p_reason));

  return v_report_id;
end;
$$;

-- ============================================================================
-- 7. Rate limiting [FOUNDER] — DB-layer, inside fn_send_message (§5 above
--    already calls this), reading system_settings.rate_limit.messages_per_
--    minute (seeded 0014, previously unenforced anywhere in the codebase —
--    src/app/api/auth/login/route.ts documents the same gap for its own
--    keys; this closes it for messaging specifically, per the founder
--    document's explicit ask, without touching login/registration/etc.,
--    which remain out of scope here).
-- ============================================================================
create or replace function fn_check_message_rate_limit(p_actor_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_limit int;
  v_recent_count int;
begin
  select (value #>> '{}')::int into v_limit
  from system_settings where key = 'rate_limit.messages_per_minute';
  v_limit := coalesce(v_limit, 30);

  select count(*) into v_recent_count
  from messages
  where sender_id = p_actor_id and created_at > now() - interval '1 minute';

  if v_recent_count >= v_limit then
    insert into security_events (user_id, event_type, metadata) values
      (p_actor_id, 'messaging.rate_limit_exceeded', jsonb_build_object('limit_per_minute', v_limit));
    raise exception 'message rate limit exceeded (% per minute)', v_limit using errcode = '42501';
  end if;
end;
$$;

-- ============================================================================
-- 8. Admin/moderator full visibility [FOUNDER] — explicit permission, not
--    fn_is_team(). "Enforce this through explicit authorization; ordinary
--    users must not receive this visibility" reads as deliberately NOT the
--    broad "every team member" pattern projects/files use (0013) — a new
--    permission key, granted narrowly (admin + project_manager; founder
--    already has every permission via 0014's cross-join). Engineers/
--    designers do NOT get platform-wide conversation visibility by default
--    under this reading; flagged as [ASSUMPTION] alongside "Developer" in
--    §1 — if "admin/moderator" was meant to include every team role,
--    that's a one-row change to the grant below, not a policy rewrite.
-- ============================================================================
insert into permissions (key, description) values
  ('moderate_messages', 'Full read access to all conversations/messages for moderation; report review; security participant removal (founder decision, 2026-09-10)')
on conflict (key) do nothing;
insert into role_permissions (role_id, permission_id)
select r.id, p.id from roles r cross join permissions p
where p.key = 'moderate_messages' and r.key in ('admin', 'project_manager')
on conflict do nothing;

create or replace function fn_is_conversation_member(p_conversation_id uuid, p_user_id uuid default auth.uid())
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from conversations c
    where c.id = p_conversation_id
    and (
      fn_has_permission('moderate_messages', p_user_id)
      or (c.type = 'project' and exists (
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
-- messages_read / conversations_read / message_edits_read /
-- message_attachments_read (0023) all key off fn_is_conversation_member, so
-- redefining it here is sufficient — no per-policy edits needed for reads.
--
-- messages_insert is different: it's a redundant defense-in-depth layer
-- behind fn_send_message (Invariant 0), not the primary gate — but since it
-- also referenced fn_is_conversation_member by name, it would have quietly
-- inherited the moderation bypass too once this migration applied, making
-- the "backup" layer more permissive than the primary one it's supposed to
-- back up. Repointed at fn_is_conversation_participant (defined above,
-- alongside the same fix in fn_send_message itself) so both layers agree:
-- moderation grants read, never send.
drop policy if exists messages_insert on messages;
create policy messages_insert on messages for insert
  with check (sender_id = auth.uid() and fn_is_conversation_participant(conversation_id, auth.uid()));

-- fn_edit_message/fn_hide_own_message check sender_id directly, not
-- membership at all, so they were never affected by this either way.

-- fn_mark_conversation_read has the same category of gap: direct
-- conversations are hard-capped at exactly 2 conversation_members rows
-- (trg_enforce_direct_conversation_size, 0024 §1) — a moderator reading via
-- fn_is_conversation_member's new permission branch is not one of those 2
-- people, and the old body would have tried inserting a 3rd row and hit
-- that trigger's exception, turning "an admin opened a DM to review it"
-- into a hard error. Read-cursor tracking is a participant-facing concept
-- anyway, so a moderator-only viewer now gets a silent no-op instead.
create or replace function fn_mark_conversation_read(p_conversation_id uuid, p_actor_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_conversation_type text;
begin
  if not fn_is_conversation_member(p_conversation_id, p_actor_id) then
    raise exception 'not a member of conversation %', p_conversation_id using errcode = '42501';
  end if;

  select type into v_conversation_type from conversations where id = p_conversation_id;
  if v_conversation_type = 'direct' and not fn_is_conversation_participant(p_conversation_id, p_actor_id) then
    return;
  end if;

  insert into conversation_members (conversation_id, user_id, last_read_at)
  values (p_conversation_id, p_actor_id, now())
  on conflict (conversation_id, user_id) do update set last_read_at = excluded.last_read_at;
end;
$$;

-- ============================================================================
-- 9. Placeholder text [FOUNDER] — "Message deleted", not 0023/the route
--    code's earlier "[message removed]" wording. No DB change needed
--    (hidden_at already exists); the two API routes that hard-coded the
--    old string are fixed in the same reconciliation pass (see chat).
-- ============================================================================

-- ============================================================================
-- 10. Attachments [FOUNDER point 5] — no DB change. 07_FILE_STORAGE_SPEC.md
--    (an existing, already-checked-in architecture doc, not the missing
--    HTTP-hardening one) already governs allowed types/size/validation,
--    enforced in the already-built upload-url/complete routes (Phase 5).
--    fn_send_message (0023, retained here) only ever attaches a file that
--    already passed that pipeline (category='message_attachment',
--    lifecycle_state='active', uploaded_by=sender) — it was never inventing
--    its own rules, so there is nothing to reconcile here once this is
--    understood; noted for completeness per the founder document's request
--    to verify it.
-- ============================================================================
