-- ============================================================================
-- Phase 12 — milestone review reminders and escalation (Master Spec §5.4).
--
-- §5.4: on delivery the deadline is set and reminder jobs are scheduled; a Critical escalation notice goes out "if the deadline
-- lapses without response"; and SILENCE IS NEVER AUTO-INTERPRETED AS APPROVAL (legal item PENDING). The columns reminders_sent /
-- escalation_status existed since 0006 and nothing used them, so a client could ignore a delivery forever and nobody was told.
--
--   * fn_deliver_milestone resets the reminder state on every (re)delivery — otherwise a second review round would inherit the
--     first round's "already escalated" and never remind again.
--   * fn_list_milestones_awaiting_review / fn_advance_milestone_escalation — what the job reads and its compare-and-set.
--   * setting milestone_review_reminder_lead_days (default 2): the client is reminded this many days before the deadline.
-- Nothing here approves, rejects, extends, or otherwise decides a milestone. Additive (one function body replaced with the same
-- signature, so the service_role-only grant from 0038 is preserved).
-- ============================================================================

insert into system_settings (key, value, is_sensitive)
values ('milestone_review_reminder_lead_days', '2', false)
on conflict (key) do nothing;

create or replace function fn_deliver_milestone(p_milestone_id uuid, p_actor_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_project_id uuid;
  v_current_status text;
  v_days numeric;
begin
  select project_id, status into v_project_id, v_current_status from milestones where id = p_milestone_id;
  if v_project_id is null then
    raise exception 'milestone % not found', p_milestone_id using errcode = 'P0002';
  end if;
  if v_current_status not in ('pending', 'in_progress', 'revision_requested') then
    raise exception 'milestone % cannot be delivered from status %', p_milestone_id, v_current_status using errcode = '23514';
  end if;

  select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end
    into v_days from system_settings where key = 'milestone_review_deadline_days';
  if v_days is null or v_days <= 0 or v_days > 90 then v_days := 7; end if;

  update milestones
    set status = 'milestone_review', delivered_at = now(),
        first_review_deadline = now() + make_interval(days => v_days::int),
        client_response = 'pending', reminders_sent = 0, escalation_status = 'none',   -- a fresh review round starts clean
        updated_at = now()
    where id = p_milestone_id;

  perform fn_transition_project_status(v_project_id, 'milestone_review', p_actor_id, 'milestone delivered');
end;
$$;

create or replace function fn_list_milestones_awaiting_review()
returns table (milestone_id uuid, project_id uuid, milestone_title text, project_title text,
               first_review_deadline timestamptz, escalation_status text)
language sql stable security definer set search_path = public, pg_temp as $$
  select m.id, m.project_id, m.title, p.title, m.first_review_deadline, coalesce(m.escalation_status, 'none')
    from milestones m join projects p on p.id = m.project_id
   where m.status = 'milestone_review' and m.client_response = 'pending' and m.first_review_deadline is not null;
$$;

-- Forward-only compare-and-set: none -> reminded, none -> escalated_to_founder, reminded -> escalated_to_founder.
-- Returns false if another run already moved it, or the client responded in the meantime (status/response changed).
create or replace function fn_advance_milestone_escalation(p_milestone_id uuid, p_from text, p_to text)
returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rows int;
begin
  if (p_from, p_to) not in (('none', 'reminded'), ('none', 'escalated_to_founder'), ('reminded', 'escalated_to_founder')) then
    raise exception 'invalid escalation move % -> %', p_from, p_to using errcode = '22023';
  end if;
  update milestones
     set escalation_status = p_to,
         reminders_sent = case when p_to = 'reminded' then reminders_sent + 1 else reminders_sent end
   where id = p_milestone_id
     and status = 'milestone_review' and client_response = 'pending'
     and coalesce(escalation_status, 'none') = p_from;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

revoke execute on function fn_list_milestones_awaiting_review() from public, anon, authenticated;
revoke execute on function fn_advance_milestone_escalation(uuid, text, text) from public, anon, authenticated;
grant execute on function fn_list_milestones_awaiting_review() to service_role;
grant execute on function fn_advance_milestone_escalation(uuid, text, text) to service_role;
