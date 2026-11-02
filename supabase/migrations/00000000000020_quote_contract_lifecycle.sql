-- Phase 3. 05_PROJECT_WORKFLOW_SPEC.md: quote acceptance alone drives
-- APPROVED (contracts are not referenced anywhere in that document — a
-- parallel paperwork track, not a project-status gate). APPROVED exits
-- automatically to DEPOSIT_PENDING with an invoice created, same action.

create or replace function fn_send_quote(p_quote_version_id uuid, p_actor_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_project_id uuid;
  v_quote_id uuid;
  v_current_status project_status;
begin
  select q.project_id, qv.quote_id into v_project_id, v_quote_id
  from quote_versions qv join quotes q on q.id = qv.quote_id
  where qv.id = p_quote_version_id;

  if v_project_id is null then
    raise exception 'quote_version % not found', p_quote_version_id using errcode = 'P0002';
  end if;

  select status into v_current_status from projects where id = v_project_id;
  if v_current_status not in ('under_review', 'consultation') then
    raise exception 'cannot send a quote from project status %', v_current_status using errcode = '23514';
  end if;

  update quote_versions set sent_at = now() where id = p_quote_version_id and sent_at is null;
  update quotes set status = 'sent', updated_at = now() where id = v_quote_id;

  perform fn_transition_project_status(v_project_id, 'quote_sent', p_actor_id, 'quote sent');
  perform fn_transition_project_status(v_project_id, 'awaiting_approval', p_actor_id, 'awaiting client response (automatic)');
end;
$$;

create or replace function fn_respond_to_quote(
  p_quote_version_id uuid,
  p_actor_id uuid,
  p_decision text, -- 'accept' | 'request_changes' | 'decline'
  p_deposit_invoice_due_days int default 7
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_project_id uuid;
  v_deposit_amount numeric(19,4);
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
    raise exception 'quote_version % already accepted or not found', p_quote_version_id using errcode = '23514';
  end if;
  update quotes set status = 'accepted', updated_at = now()
    where id = (select quote_id from quote_versions where id = p_quote_version_id);

  perform fn_transition_project_status(v_project_id, 'approved', p_actor_id, 'quote accepted');

  select total * (deposit_percent / 100.0) into v_deposit_amount
  from quote_versions where id = p_quote_version_id;

  insert into invoices (project_id, amount, currency, status, due_at)
  select v_project_id, v_deposit_amount, currency, 'issued', now() + make_interval(days => p_deposit_invoice_due_days)
  from quote_versions where id = p_quote_version_id;

  perform fn_transition_project_status(v_project_id, 'deposit_pending', p_actor_id, 'deposit invoice created (automatic)');
end;
$$;

-- Contract acceptance: parallel paperwork track, does not itself move
-- projects.status (05_PROJECT_WORKFLOW_SPEC.md never references it) — this
-- function's only job is the accept-with-matching-version-and-hash check
-- (Invariant 10 stale-view protection) and freezing the row.
create or replace function fn_accept_contract(
  p_contract_version_id uuid,
  p_actor_id uuid,
  p_expected_version_number int,
  p_expected_document_hash text
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_row contract_versions%rowtype;
begin
  select * into v_row from contract_versions where id = p_contract_version_id for update;
  if v_row.id is null then
    raise exception 'contract_version % not found', p_contract_version_id using errcode = 'P0002';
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
$$;
