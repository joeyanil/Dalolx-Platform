-- Founder decisions, 2026-09-12 (Phase 7 continuation — recorded here per
-- repo convention rather than as a standalone status doc; see this
-- migration's own comments for the full "why", same pattern 0024 used for
-- 2026-09-10's decisions).
--
-- Two changes, both DB-layer only, no new tables/columns:
--
-- 1. DM eligibility & archive authority. "Developer" never existed as a
--    `roles` row (0024 §1 already flagged this as [ASSUMPTION], mapped
--    provisionally to fn_is_team()). The founder has now resolved it: retire
--    "Developer"/fn_is_team() entirely from this feature. The real rule is
--    "a client may initiate a 1:1 DM with any team member assigned to that
--    client's project" — project_members membership itself is the
--    authorization, not a `roles`/`user_roles` lookup. This is deliberately
--    role-agnostic: a future QA/support role (or any role not yet invented)
--    works automatically the moment someone is added to project_members, no
--    fn_is_team()/roles-table edit ever needed again for this feature — the
--    founder's own stated reasoning for why this must not be a role check.
--
--    fn_is_team() is NOT removed from fn_moderate_hide_message — that's a
--    different authorization concept (who may hide a message in a
--    conversation they already participate in), not part of the
--    "Developer"/DM-eligibility framing this decision addresses. Left
--    untouched deliberately, not overlooked.
--
-- 2. moderate_messages (0024 §8) widened to admin + project_manager (already
--    granted, unchanged) + founder (newly granted). 0024's own inline
--    comment claimed "founder gets everything automatically", but that's
--    only true for permissions that existed at 0014's original seed time —
--    moderate_messages didn't exist yet in 0014, and 0024's grant insert
--    only listed ('admin','project_manager'), so founders were never
--    actually granted it. Verified by reading 0014 and 0024 directly, not
--    assumed. Fixed here with one more row via the same insert pattern —
--    no new OR-branch added at any of the existing fn_has_permission(
--    'moderate_messages', ...) call sites, so there is exactly one place
--    ("does this role hold the permission") that can ever disagree with
--    itself, per the founder's own "no redundant/conflicting path"
--    instruction.
--
--    Owner is not separately special-cased here: per the founder's own
--    framing (Dalolx is currently founder-operated, the founders are
--    currently doing the project work themselves), the owner is expected to
--    also hold the founder role in practice. fn_is_founder_or_owner()
--    already exists as the established pattern if an owner-without-founder-
--    role case ever needs covering — not added speculatively now.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1a. The new eligibility predicate. Directional: true if
-- p_team_side_user_id is a project_members row on a project whose
-- organization_members contains p_client_side_user_id. Structurally the same
-- join fn_is_conversation_participant (0024) already uses for the 'project'
-- conversation type — same two tables, same shape, factored out here so
-- fn_start_direct_conversation and fn_archive_conversation both call one
-- definition instead of two independently-drifting inline copies.
-- ----------------------------------------------------------------------------
create or replace function fn_is_project_team_counterpart(p_team_side_user_id uuid, p_client_side_user_id uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from project_members pm
    join projects pr on pr.id = pm.project_id
    join organization_members om on om.organization_id = pr.organization_id
    where pm.user_id = p_team_side_user_id and om.user_id = p_client_side_user_id
  );
$$;

-- ----------------------------------------------------------------------------
-- 1b. fn_start_direct_conversation — eligibility rewritten to drop
-- fn_is_team() entirely. Self-check, blocking check, and reuse/dedupe logic
-- below are unchanged from 0024 (copied verbatim); only v_eligible's
-- computation and the exception message differ.
-- ----------------------------------------------------------------------------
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
    fn_is_project_team_counterpart(p_actor_id, p_other_user_id)
    or fn_is_project_team_counterpart(p_other_user_id, p_actor_id)
  into v_eligible;

  if not v_eligible then
    insert into security_events (user_id, event_type, metadata) values
      (p_actor_id, 'messaging.dm_eligibility_denied', jsonb_build_object('other_user_id', p_other_user_id));
    raise exception 'DM eligibility requires a Client and a Project Team Member sharing a project (founder decision, 2026-09-12)'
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
    -- Rejoin semantics (0024 §4): starting a DM with someone you'd left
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

-- ----------------------------------------------------------------------------
-- 1c. fn_archive_conversation — "only a Developer/team member" retired the
-- same way. Type is checked first (archiving only makes sense for a direct
-- conversation at all — unchanged ordering intent from 0024, just moved
-- ahead of the authority check since the authority check now needs to know
-- who the "other" party on THIS conversation is, which is only a coherent
-- question for a direct conversation). Authority is then re-derived from the
-- actual other member of this specific conversation via
-- fn_is_project_team_counterpart — not a global "is this person team" flag —
-- so it's always answered relative to this conversation's real counterpart.
-- ----------------------------------------------------------------------------
create or replace function fn_archive_conversation(p_conversation_id uuid, p_actor_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_other_member uuid;
begin
  if (select type from conversations where id = p_conversation_id) is distinct from 'direct' then
    raise exception 'only direct conversations can be archived' using errcode = '23514';
  end if;

  select user_id into v_other_member from conversation_members
  where conversation_id = p_conversation_id and user_id <> p_actor_id limit 1;

  if v_other_member is null or not fn_is_project_team_counterpart(p_actor_id, v_other_member) then
    raise exception 'only the Project Team Member on this conversation may archive it' using errcode = '42501';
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

-- ----------------------------------------------------------------------------
-- 2. moderate_messages widened to include founder. Same insert pattern as
-- 0024 §8; `on conflict do nothing` (role_id, permission_id is the primary
-- key — 0001) makes this safe even though admin/project_manager rows
-- already exist — only the missing founder row is actually added.
-- ----------------------------------------------------------------------------
insert into role_permissions (role_id, permission_id)
select r.id, p.id from roles r cross join permissions p
where p.key = 'moderate_messages' and r.key = 'founder'
on conflict do nothing;
