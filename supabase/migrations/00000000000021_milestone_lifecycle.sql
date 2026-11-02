-- Phase 4. 05_PROJECT_WORKFLOW_SPEC.md: MILESTONE_REVIEW entry = delivered_at
-- set; exits to MILESTONE_APPROVED / REVISION_REQUESTED / DISPUTED via
-- client action; MILESTONE_APPROVED exits to IN_PROGRESS (more milestones
-- remain) or COMPLETED (this was the last one) — Invariant 6 re-validated
-- inside fn_transition_project_status itself (migration 0012), not
-- re-checked here redundantly.

create or replace function fn_deliver_milestone(p_milestone_id uuid, p_actor_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_project_id uuid;
  v_current_status text;
begin
  select project_id, status into v_project_id, v_current_status from milestones where id = p_milestone_id;
  if v_project_id is null then
    raise exception 'milestone % not found', p_milestone_id using errcode = 'P0002';
  end if;
  if v_current_status not in ('pending', 'in_progress', 'revision_requested') then
    raise exception 'milestone % cannot be delivered from status %', p_milestone_id, v_current_status using errcode = '23514';
  end if;

  update milestones
    set status = 'milestone_review', delivered_at = now(),
        first_review_deadline = now() + interval '5 days', updated_at = now()
    where id = p_milestone_id;

  perform fn_transition_project_status(v_project_id, 'milestone_review', p_actor_id, 'milestone delivered');
end;
$$;

create or replace function fn_respond_to_milestone(
  p_milestone_id uuid,
  p_actor_id uuid,
  p_decision text, -- 'approve' | 'request_revision' | 'dispute'
  p_comment text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_project_id uuid;
  v_remaining_unapproved int;
  v_next_status project_status;
begin
  if p_decision not in ('approve', 'request_revision', 'dispute') then
    raise exception 'invalid decision %', p_decision using errcode = '22023';
  end if;

  select project_id into v_project_id from milestones where id = p_milestone_id;
  if v_project_id is null then
    raise exception 'milestone % not found', p_milestone_id using errcode = 'P0002';
  end if;

  -- milestone_reviews.decision's CHECK constraint (migration 0006) expects
  -- 'approved'/'revision_requested'/'disputed' (state-oriented), while
  -- p_decision here is action-oriented ('approve'/'request_revision'/
  -- 'dispute') to match fn_respond_to_quote's naming convention — mapped
  -- explicitly rather than silently relying on them happening to match.
  insert into milestone_reviews (milestone_id, reviewed_by, decision, comment)
  values (
    p_milestone_id, p_actor_id,
    case p_decision
      when 'approve' then 'approved'
      when 'request_revision' then 'revision_requested'
      when 'dispute' then 'disputed'
    end,
    p_comment
  );

  if p_decision = 'approve' then
    update milestones set status = 'approved', client_response = 'approved', updated_at = now() where id = p_milestone_id;

    select count(*) into v_remaining_unapproved from milestones
      where project_id = v_project_id and status <> 'approved';

    perform fn_transition_project_status(v_project_id, 'milestone_approved', p_actor_id, 'milestone approved');
    v_next_status := case when v_remaining_unapproved = 0 then 'completed' else 'in_progress' end;
    begin
      perform fn_transition_project_status(v_project_id, v_next_status, p_actor_id,
        case when v_next_status = 'completed' then 'final milestone approved' else 'next milestone begins' end);
    exception when others then
      -- v_next_status = 'completed' can legitimately fail its own guard
      -- (an unpaid invoice remains) even though every milestone is now
      -- approved — the milestone approval itself must still stand; the
      -- project simply stays at MILESTONE_APPROVED until the outstanding
      -- invoice is settled, rather than the whole response being rolled
      -- back. Mirrors fn_verify_payment's identical "not yet eligible,
      -- not an error" handling in migration 0012.
      if v_next_status <> 'completed' then
        raise; -- the in_progress case has no legitimate reason to fail; a
                -- real error here should propagate, not be swallowed.
      end if;
    end;

  elsif p_decision = 'request_revision' then
    update milestones set status = 'revision_requested', client_response = 'revision_requested', updated_at = now() where id = p_milestone_id;
    insert into revision_requests (milestone_id, requested_by, description) values (p_milestone_id, p_actor_id, coalesce(p_comment, ''));
    perform fn_transition_project_status(v_project_id, 'revision_requested', p_actor_id, 'client requested revision');
    perform fn_transition_project_status(v_project_id, 'in_progress', p_actor_id, 'team resumes work on revision');

  else -- dispute
    update milestones set status = 'disputed', client_response = 'disputed', updated_at = now() where id = p_milestone_id;
    insert into disputes (project_id, milestone_id, opened_by, reason) values (v_project_id, p_milestone_id, p_actor_id, coalesce(p_comment, 'milestone disputed'));
    perform fn_transition_project_status(v_project_id, 'disputed', p_actor_id, 'client disputed the milestone');
  end if;
end;
$$;
