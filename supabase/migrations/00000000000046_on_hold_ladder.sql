-- ============================================================================
-- Phase 11 — ON_HOLD: entering/leaving a hold, and the reminder ladder's bookkeeping.
-- Master Spec §5.3, 05_PROJECT_WORKFLOW_SPEC.md "ON_HOLD".
--
-- Gap found in review: the schema had `waiting_on` and the transition function could enter ON_HOLD, but
-- NOTHING could set `waiting_on` (fn_transition_project_status carries the existing value forward, and the
-- `resume_state_only_when_paused` CHECK forbids setting it before the status changes), and no API existed to
-- hold or resume a project. So no project could ever be legitimately "on hold waiting on X", and the spec's
-- reminder ladder had nothing to act on.
--
--  fn_hold_project   transition to ON_HOLD and record waiting_on, atomically (one transaction)
--  fn_resume_project transition back to resume_state
--  fn_list_on_hold_projects / fn_advance_hold_ladder   what the reminder job reads and its compare-and-set
--
-- The hold's start is derived from project_status_history (the latest entry INTO on_hold), so it is correct for
-- any path into ON_HOLD, not just fn_hold_project. The ladder position is stored per hold: hold_ladder_for
-- remembers WHICH hold (by its start time) hold_ladder_stage belongs to, so a second hold on the same project
-- starts again from rung 0 with no reset step that could be forgotten.
-- Additive only; nothing existing is altered. All EXECUTE is service_role only (see 0038).
-- ============================================================================

alter table projects
  add column hold_ladder_stage smallint not null default 0 check (hold_ladder_stage between 0 and 3),
  add column hold_ladder_for timestamptz;

create or replace function fn_hold_project(p_project_id uuid, p_actor_id uuid, p_waiting_on text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_waiting_on is null or p_waiting_on not in ('client','team','payment','external_dependency') then
    raise exception 'waiting_on must be one of client, team, payment, external_dependency' using errcode = '22023';
  end if;

  perform fn_transition_project_status(p_project_id, 'on_hold', p_actor_id, coalesce(nullif(btrim(p_reason), ''), 'placed on hold'));

  -- The transition left waiting_on null; the project is now on_hold, so the CHECK allows setting it.
  update projects set waiting_on = p_waiting_on where id = p_project_id;
end;
$$;

create or replace function fn_resume_project(p_project_id uuid, p_actor_id uuid, p_reason text default null)
returns project_status
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status project_status;
  v_resume project_status;
begin
  select status, resume_state into v_status, v_resume from projects where id = p_project_id;
  if v_status is null then
    raise exception 'project % not found', p_project_id using errcode = 'P0002';
  end if;
  if v_status <> 'on_hold' or v_resume is null then
    raise exception 'project is not on hold' using errcode = '23514';
  end if;

  perform fn_transition_project_status(p_project_id, v_resume, p_actor_id, coalesce(nullif(btrim(p_reason), ''), 'resumed from hold'));
  return v_resume;
end;
$$;

-- Everything the reminder job needs about each current hold, in one round trip.
create or replace function fn_list_on_hold_projects()
returns table (project_id uuid, title text, organization_id uuid, waiting_on text, hold_started_at timestamptz, ladder_stage smallint)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.id, p.title, p.organization_id, p.waiting_on, h.started_at,
         case when p.hold_ladder_for is not distinct from h.started_at then p.hold_ladder_stage else 0::smallint end
    from projects p
    join lateral (
      select max(created_at) as started_at from project_status_history
       where project_id = p.id and to_status = 'on_hold'
    ) h on h.started_at is not null
   where p.status = 'on_hold' and p.waiting_on is not null;
$$;

-- Compare-and-set: moves the ladder from p_from to p_to for THIS hold only, and only while the project is still
-- on hold. Returns false if someone else already advanced it, or the hold ended / a new hold began meanwhile.
create or replace function fn_advance_hold_ladder(p_project_id uuid, p_hold_started_at timestamptz, p_from smallint, p_to smallint)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_rows int;
begin
  if p_to <= p_from or p_to > 3 or p_from < 0 then
    raise exception 'ladder can only move forward within 0..3' using errcode = '22023';
  end if;

  update projects
     set hold_ladder_stage = p_to, hold_ladder_for = p_hold_started_at
   where id = p_project_id
     and status = 'on_hold'
     and (select max(created_at) from project_status_history where project_id = p_project_id and to_status = 'on_hold') = p_hold_started_at
     and case when hold_ladder_for is not distinct from p_hold_started_at then hold_ladder_stage else 0 end = p_from;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

revoke execute on function fn_hold_project(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function fn_resume_project(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function fn_list_on_hold_projects() from public, anon, authenticated;
revoke execute on function fn_advance_hold_ladder(uuid, timestamptz, smallint, smallint) from public, anon, authenticated;
grant execute on function fn_hold_project(uuid, uuid, text, text) to service_role;
grant execute on function fn_resume_project(uuid, uuid, text) to service_role;
grant execute on function fn_list_on_hold_projects() to service_role;
grant execute on function fn_advance_hold_ladder(uuid, timestamptz, smallint, smallint) to service_role;
