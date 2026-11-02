-- ============================================================================
-- Phase 10 (hardening) — F-11: the client-side decision functions never checked WHO the actor is.
--
-- fn_respond_to_quote, fn_respond_to_milestone and fn_accept_contract trusted `p_actor_id`. Their
-- routes (quotes/:id/respond, milestones/:id/{approve,request-revision,dispute}, contracts/:id/accept)
-- authorize only by an RLS-scoped SELECT of the row — and RLS (rightly) lets every TEAM member read
-- every project. So any team member, down to the lowest-privilege designer, could accept a quote,
-- approve their own milestone (unlocking the next invoice / completing the project), or accept a
-- contract on the client's behalf. 03_API_CONTRACTS.md specifies `client session | org member` for all
-- three, and Invariant 0 (defense in depth) requires that rule to hold in the database, not only in the
-- route. (Invariants 9/10 then make what the client accepted immutable — they presuppose the right party
-- did the accepting.)
--
-- Fix: each function now requires the actor to be a member of the project's client organization
-- (organization_members), raising 42501 otherwise. Bodies are the live definitions with that one
-- check inserted immediately after the existence lookup; nothing else changed.
-- (Function ACLs are preserved by CREATE OR REPLACE; 0038 already restricts EXECUTE to service_role.)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_respond_to_quote(p_quote_version_id uuid, p_actor_id uuid, p_decision text, p_deposit_invoice_due_days integer DEFAULT 7)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_project_id uuid;
  v_deposit_amount numeric(19,4);
  v_total numeric(19,4);
  v_milestones_total numeric(19,4);
begin
  if p_decision not in ('accept', 'request_changes', 'decline') then
    raise exception 'invalid decision %', p_decision using errcode = '22023';
  end if;

  select q.project_id into v_project_id
  from quote_versions qv join quotes q on q.id = qv.quote_id
  where qv.id = p_quote_version_id;
  if v_project_id is null then
    raise exception 'quote_version % not found', p_quote_version_id using errcode = 'P0002';
  end if;
  -- Phase 10 (finding F-11): 03_API_CONTRACTS.md lists this action as `client session | org member`.
  -- The routes only prove the caller can SEE the row (RLS), which every team member can for every
  -- project — and this function previously never checked p_actor_id at all, so any team member
  -- could act as the client. The actor must belong to the project's CLIENT organization.
  if not exists (
    select 1 from projects p join organization_members om on om.organization_id = p.organization_id
    where p.id = v_project_id and om.user_id = p_actor_id
  ) then
    raise exception 'actor is not a member of the project''s client organization' using errcode = '42501';
  end if;

  if p_decision = 'request_changes' then
    perform fn_transition_project_status(v_project_id, 'consultation', p_actor_id, 'client requested changes');
    return;
  end if;

  if p_decision = 'decline' then
    perform fn_transition_project_status(v_project_id, 'cancelled', p_actor_id, 'client declined the quote');
    return;
  end if;

  -- accept — Invariant 9: this UPDATE is the one legitimate write to
  -- accepted_at; trg_lock_accepted_quote_version (migration 0012) freezes
  -- the row the instant this commits, including against this same function
  -- being called again on the same row.
  update quote_versions set accepted_at = now() where id = p_quote_version_id and accepted_at is null;
  if not found then
    -- 12_TESTING_ACCEPTANCE_SPEC.md §2.2: already accepted (by this call
    -- or a concurrent one) — idempotent no-op, not an error. The row is
    -- already exactly where a successful accept leaves it.
    return;
  end if;

  -- 02_DATABASE_SPEC.md §7 / 08 §3: sum(milestones.amount) + deposit_amount
  -- must reconcile against the version's total before acceptance is allowed
  -- to proceed any further. Same epsilon as itemsMatchSubtotal
  -- (src/domain/quotes/reconciliation.ts) for the identical reason: numeric
  -- rounding, not a real mismatch, shouldn't block a legitimate accept.
  select total, total * (deposit_percent / 100.0) into v_total, v_deposit_amount
  from quote_versions where id = p_quote_version_id;

  select coalesce(sum(amount), 0) into v_milestones_total from milestones where project_id = v_project_id;

  if abs((v_milestones_total + v_deposit_amount) - v_total) >= 0.01 then
    raise exception 'milestones (%) + deposit (%) do not reconcile against quote total (%) — accept refused',
      v_milestones_total, v_deposit_amount, v_total using errcode = '23514';
  end if;

  update quotes set status = 'accepted', updated_at = now()
    where id = (select quote_id from quote_versions where id = p_quote_version_id);

  perform fn_transition_project_status(v_project_id, 'approved', p_actor_id, 'quote accepted');

  insert into invoices (project_id, amount, currency, status, due_at)
  select v_project_id, v_deposit_amount, currency, 'issued', now() + make_interval(days => p_deposit_invoice_due_days)
  from quote_versions where id = p_quote_version_id;

  perform fn_transition_project_status(v_project_id, 'deposit_pending', p_actor_id, 'deposit invoice created (automatic)');
end;
$function$;

CREATE OR REPLACE FUNCTION public.fn_respond_to_milestone(p_milestone_id uuid, p_actor_id uuid, p_decision text, p_comment text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_project_id uuid;
  v_sequence int;
  v_remaining_unapproved int;
  v_next_status project_status;
begin
  if p_decision not in ('approve', 'request_revision', 'dispute') then
    raise exception 'invalid decision %', p_decision using errcode = '22023';
  end if;

  select project_id, sequence into v_project_id, v_sequence from milestones where id = p_milestone_id;
  if v_project_id is null then
    raise exception 'milestone % not found', p_milestone_id using errcode = 'P0002';
  end if;
  -- Phase 10 (finding F-11): 03_API_CONTRACTS.md lists this action as `client session | org member`.
  -- The routes only prove the caller can SEE the row (RLS), which every team member can for every
  -- project — and this function previously never checked p_actor_id at all, so any team member
  -- could act as the client. The actor must belong to the project's CLIENT organization.
  if not exists (
    select 1 from projects p join organization_members om on om.organization_id = p.organization_id
    where p.id = v_project_id and om.user_id = p_actor_id
  ) then
    raise exception 'actor is not a member of the project''s client organization' using errcode = '42501';
  end if;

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

    -- Unlock the next milestone's invoice (05_PROJECT_WORKFLOW_SPEC.md,
    -- MILESTONE_APPROVED row) — a no-op insert (WHERE NOT EXISTS ... LIMIT 1
    -- against zero matching rows) if there is no next milestone.
    insert into invoices (project_id, milestone_id, amount, currency, status, due_at)
    select m.project_id, m.id, m.amount, i0.currency, 'issued', now() + interval '7 days'
    from milestones m
    join invoices i0 on i0.project_id = m.project_id and i0.milestone_id is null
    where m.project_id = v_project_id and m.sequence = v_sequence + 1
      and not exists (select 1 from invoices where milestone_id = m.id)
    limit 1;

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
$function$;

CREATE OR REPLACE FUNCTION public.fn_accept_contract(p_contract_version_id uuid, p_actor_id uuid, p_expected_version_number integer, p_expected_document_hash text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_row contract_versions%rowtype;
begin
  select * into v_row from contract_versions where id = p_contract_version_id for update;
  if v_row.id is null then
    raise exception 'contract_version % not found', p_contract_version_id using errcode = 'P0002';
  end if;
  -- Phase 10 (finding F-11): 03_API_CONTRACTS.md lists this action as `client session | org member`.
  -- The routes only prove the caller can SEE the row (RLS), which every team member can for every
  -- project — and this function previously never checked p_actor_id at all, so any team member
  -- could act as the client. The actor must belong to the project's CLIENT organization.
  if not exists (
    select 1 from projects p join organization_members om on om.organization_id = p.organization_id
    where p.id = (select c.project_id from contracts c where c.id = v_row.contract_id) and om.user_id = p_actor_id
  ) then
    raise exception 'actor is not a member of the project''s client organization' using errcode = '42501';
  end if;
  if v_row.state = 'accepted' then
    raise exception 'contract_version % already accepted' , p_contract_version_id using errcode = '23514';
  end if;
  if v_row.version_number is distinct from p_expected_version_number
     or v_row.document_hash is distinct from p_expected_document_hash then
    raise exception 'stale contract view — version/hash mismatch, re-fetch before accepting' using errcode = '40001';
  end if;

  update contract_versions
    set state = 'accepted', accepted_at = now(), accepted_by = p_actor_id
    where id = p_contract_version_id;
  update contracts set status = 'accepted', updated_at = now() where id = v_row.contract_id;
end;
$function$;
