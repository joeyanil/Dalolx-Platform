-- Phase 3. 12_TESTING_ACCEPTANCE_SPEC.md §2.2 (Invariant 9) and
-- 03_API_CONTRACTS.md §4's own respond row both require: "re-accepting an
-- already-accepted quote is an idempotent no-op, not an error." The
-- original fn_respond_to_quote (0020) did the opposite — it raised
-- 'quote_version % already accepted or not found' on any repeat accept.
--
-- Worse than just "wrong status code": POST /api/quotes/[id]/respond's own
-- toSafeApiError patterns test `/not found/i` BEFORE `/already accepted/i`,
-- and that exact message contains "not found" as a substring — so a repeat
-- accept was being reported to the client as 404 "quote version not
-- found" (looks like it never existed) rather than even the wrong-but-
-- closer 409. Found by literally re-deriving §2.2's given/when/then against
-- the real function body and the real route, not assumed correct because
-- the IDOR-class audit (PHASE_8_SECURITY_RECONCILIATION.md §1) had already
-- reviewed this same route for a different concern.
--
-- Fix, at the source rather than papering over it in the route: the
-- earlier `if v_project_id is null then raise exception '...not found'`
-- check already guarantees the row exists by the time execution reaches
-- the accept branch, so reaching `if not found` on the accepted_at update
-- can now only mean "already accepted" (by this call or a concurrent one)
-- — safe to treat as a silent, successful no-op rather than raising at
-- all. The route's stale "already accepted" pattern is dead code after
-- this (kept harmless rather than removed, in case a future edge case
-- ever produces that text again).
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
    -- 12_TESTING_ACCEPTANCE_SPEC.md §2.2: already accepted (by this call
    -- or a concurrent one) — idempotent no-op, not an error. The row is
    -- already exactly where a successful accept leaves it.
    return;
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

-- create or replace preserves the existing EXECUTE revocation from 0028
-- (REVOKE is not undone by redefining a function's body), but stated
-- explicitly and re-applied here rather than assumed, since this is
-- exactly the kind of silent-regression class 0028 itself was written to
-- close — worth being certain rather than right by accident.
revoke execute on function fn_respond_to_quote(uuid, uuid, text, int) from anon, authenticated;
