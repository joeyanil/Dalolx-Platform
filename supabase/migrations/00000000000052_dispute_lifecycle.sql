-- ============================================================================
-- Phase 12 — disputes: open from the project, and resolve atomically (Master Spec §13, API contract §3).
--
-- Defects found in review of the Phase 3/4 dispute code:
--  1. POST /api/disputes/:id/resolve updated the dispute and THEN transitioned the project in a second call, with no rollback.
--     A failure in between left a "resolved" dispute on a project still frozen as DISPUTED.
--  2. Resolving never touched the DISPUTED MILESTONE. It stayed 'disputed' forever, and no function accepts that status
--     (deliver needs pending/in_progress/revision_requested; respond needs milestone_review), so the milestone was permanently stuck.
--  3. Resolution was gated on manage_projects (project managers too); the API contract says founder/owner.
--  4. A client could only dispute through a milestone; the contract's project-level `POST /api/disputes` did not exist.
--
-- fn_open_dispute / fn_resolve_dispute each do their whole job in ONE transaction. Resolution never refunds anything (Invariant 14).
-- Resolution outcome for a milestone dispute: 'back_to_review' (the client reviews it again, fresh deadline) or 'rework' (work reopens
-- as a revision). Additive; EXECUTE for service_role only (0038).
-- ============================================================================

create unique index if not exists disputes_one_open_per_project on disputes (project_id) where status = 'open';

create or replace function fn_open_dispute(
  p_project_id uuid, p_actor_id uuid, p_reason text, p_description text default null, p_milestone_id uuid default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_org uuid;
  v_status project_status;
  v_dispute_id uuid;
begin
  select organization_id, status into v_org, v_status from projects where id = p_project_id;
  if v_org is null then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if not (fn_is_team(p_actor_id) or exists (
        select 1 from organization_members m where m.organization_id = v_org and m.user_id = p_actor_id)) then
    raise exception 'only a member of the client organization or the team may open a dispute' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) = 0 or length(p_reason) > 500 then
    raise exception 'a reason of 1-500 characters is required' using errcode = '22023';
  end if;
  if p_milestone_id is not null and not exists (select 1 from milestones where id = p_milestone_id and project_id = p_project_id) then
    raise exception 'milestone does not belong to this project' using errcode = '22023';
  end if;
  if exists (select 1 from disputes where project_id = p_project_id and status = 'open') then
    raise exception 'this project already has an open dispute' using errcode = '23505';
  end if;

  insert into disputes (project_id, milestone_id, opened_by, reason, description)
  values (p_project_id, p_milestone_id, p_actor_id, btrim(p_reason), nullif(btrim(coalesce(p_description, '')), ''))
  returning id into v_dispute_id;

  -- The state machine decides where a dispute is possible (in_progress, milestone_review). If it refuses, the whole call —
  -- including the insert above — rolls back.
  perform fn_transition_project_status(p_project_id, 'disputed', p_actor_id, 'dispute opened');
  return v_dispute_id;
end;
$$;

create or replace function fn_resolve_dispute(p_dispute_id uuid, p_actor_id uuid, p_resolution text, p_outcome text default 'back_to_review')
returns uuid   -- the project id
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_project_id uuid;
  v_milestone_id uuid;
  v_status text;
  v_resume project_status;
  v_days numeric;
begin
  if not fn_is_founder_or_owner(p_actor_id) then
    raise exception 'only a founder or the owner may resolve a dispute' using errcode = '42501';
  end if;
  if p_resolution is null or length(btrim(p_resolution)) = 0 or length(p_resolution) > 2000 then
    raise exception 'a resolution of 1-2000 characters is required' using errcode = '22023';
  end if;
  if p_outcome not in ('back_to_review', 'rework') then
    raise exception 'outcome must be back_to_review or rework' using errcode = '22023';
  end if;

  select project_id, milestone_id, status into v_project_id, v_milestone_id, v_status
    from disputes where id = p_dispute_id for update;
  if v_project_id is null then
    raise exception 'dispute not found' using errcode = 'P0002';
  end if;
  if v_status <> 'open' then
    raise exception 'dispute already resolved' using errcode = '23505';
  end if;

  update disputes set status = 'resolved', resolution = btrim(p_resolution), resolved_at = now() where id = p_dispute_id;

  select coalesce(resume_state, 'in_progress') into v_resume from projects where id = v_project_id;
  perform fn_transition_project_status(v_project_id, v_resume, p_actor_id, 'dispute resolved');

  if v_milestone_id is not null and exists (select 1 from milestones where id = v_milestone_id and status = 'disputed') then
    if p_outcome = 'back_to_review' and v_resume = 'milestone_review' then
      select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end
        into v_days from system_settings where key = 'milestone_review_deadline_days';
      if v_days is null or v_days <= 0 or v_days > 90 then v_days := 7; end if;
      update milestones
         set status = 'milestone_review', client_response = 'pending', reminders_sent = 0, escalation_status = 'none',
             first_review_deadline = now() + make_interval(days => v_days::int), updated_at = now()
       where id = v_milestone_id;
    else
      -- rework (or a project that is not in milestone_review): the milestone reopens as a revision, exactly like a client's
      -- revision request, so it can be redelivered.
      update milestones set status = 'revision_requested', client_response = 'revision_requested', updated_at = now() where id = v_milestone_id;
      insert into revision_requests (milestone_id, requested_by, description) values (v_milestone_id, p_actor_id, 'Dispute resolved: ' || btrim(p_resolution));
      if v_resume = 'milestone_review' then
        perform fn_transition_project_status(v_project_id, 'revision_requested', p_actor_id, 'dispute resolved: rework');
        perform fn_transition_project_status(v_project_id, 'in_progress', p_actor_id, 'team resumes work');
      end if;
    end if;
  end if;
  return v_project_id;
end;
$$;

revoke execute on function fn_open_dispute(uuid, uuid, text, text, uuid) from public, anon, authenticated;
revoke execute on function fn_resolve_dispute(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function fn_open_dispute(uuid, uuid, text, text, uuid) to service_role;
grant execute on function fn_resolve_dispute(uuid, uuid, text, text) to service_role;

-- Every legitimate write to `disputes` now goes through fn_open_dispute / fn_resolve_dispute / fn_respond_to_milestone (all
-- service-role, definer). The old interactive INSERT policy let ANY member of a project insert a dispute row straight through the
-- database API — skipping the state change, choosing its own status/resolution, and fabricating evidence. Close it.
drop policy if exists disputes_insert on disputes;
revoke insert, update, delete on disputes from authenticated;
