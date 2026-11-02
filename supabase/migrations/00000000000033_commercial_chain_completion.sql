-- Phase 4 (Commercial/payments). Three defects found while walking
-- DALOLX_IMPLEMENTATION_BLUEPRINT.md's Checkpoint E / 12_TESTING_ACCEPTANCE_SPEC.md
-- §2.1/§2.3 for real (not by reading the SQL) — see PHASE_GATE_PROTOCOL.md §3's
-- Phase 4 row for the narrative. All three block the phase's own stated DoD:
-- "a project can be walked from APPROVED through a verified deposit, a
-- delivered+approved milestone, to COMPLETED purely via API calls."

-- ============================================================================
-- 1. payments.method / payment_proofs.method CHECK vs the real enum
-- ============================================================================
-- 02_DATABASE_SPEC.md §7 has always specified `method text not null, --
-- 'cbe'|'telebirr'|'usdt_trc20'|'payoneer'` and 08_PAYMENT_COMMERCIAL_SPEC.md
-- §6 names the same four real payment rails. Migration 0005 instead created
-- the CHECK constraint with placeholder values ('bank_transfer'/'mobile_money'
-- /'other') that match no real rail. A later session updated
-- submitPaymentSchema (src/validation/payments.ts) to require the *real*
-- enum values without updating the DB CHECK to match — flagged explicitly in
-- PHASE_8_SECURITY_RECONCILIATION.md §9 as "deliberately left as-is...a
-- separate, larger decision" and carried into the Phase 4 ledger row
-- unresolved. Net effect verified this session: PaymentSubmitForm.tsx still
-- submits the old placeholder values (its own comment explains why), so the
-- three surfaces (form, Zod schema, DB CHECK) each disagreed with the other
-- two and payment submission could not have worked through any consistent
-- path. Per this repo's own authority order (spec is law; fix code, not the
-- spec) and 08's own "enum-extensible for future networks/methods" framing,
-- the DB CHECK is the one that was wrong — brought in line with the other
-- two here, not the other way around.
alter table payments drop constraint payments_method_check;
alter table payments add constraint payments_method_check
  check (method in ('cbe','telebirr','usdt_trc20','payoneer'));

alter table payment_proofs drop constraint payment_proofs_method_check;
alter table payment_proofs add constraint payment_proofs_method_check
  check (method in ('cbe','telebirr','usdt_trc20','payoneer'));

-- ============================================================================
-- 2. invoices.status was never actually recomputed anywhere
-- ============================================================================
-- invoices.status defaults to 'issued' and no code path anywhere in the
-- codebase (grepped supabase/migrations/*.sql and src/**) ever moved it to
-- 'partially_paid' or 'paid'. This is silently fatal: fn_transition_project_status's
-- own MILESTONE_APPROVED -> COMPLETED guard (this same migration file,
-- section 1) refuses the transition while `exists (select 1 from invoices
-- where project_id = p_project_id and status not in ('paid'))` — which is
-- unconditionally true for every project that has ever had an invoice, since
-- nothing could ever make that predicate false. Walked by hand this session
-- (scripts/local-postgres-only/phase4_e2e_walkthrough.sql): deposit invoice
-- fully allocated to a verified payment, single milestone delivered and
-- approved, COMPLETED still refused with "unpaid invoice(s) remain" — Phase
-- 4's own Checkpoint E is unreachable without this fix, not a hypothetical.
--
-- A dedicated recompute function (rather than inlining the sum in each
-- caller) so every future write path that touches payment_allocations calls
-- the same, single source of truth rather than re-deriving the arithmetic.
-- Only *verified* payments count — an allocation against a still-submitted
-- payment must not make an invoice look paid (Invariant 4).
create or replace function fn_recompute_invoice_status(p_invoice_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_invoice_amount numeric(19,4);
  v_verified_allocated numeric(19,4);
begin
  select amount into v_invoice_amount from invoices where id = p_invoice_id;
  if v_invoice_amount is null then
    return; -- invoice doesn't exist (or was never linked) — nothing to recompute
  end if;

  select coalesce(sum(pa.amount), 0) into v_verified_allocated
  from payment_allocations pa
  join payments p on p.id = pa.payment_id
  where pa.invoice_id = p_invoice_id and p.status = 'verified';

  update invoices set
    status = case
      when v_verified_allocated >= v_invoice_amount then 'paid'
      when v_verified_allocated > 0 then 'partially_paid'
      else 'issued'
    end,
    updated_at = now()
  where id = p_invoice_id and status <> 'void';  -- never resurrect a voided invoice
end;
$$;

-- ============================================================================
-- 3. Milestone invoicing never actually existed for anything but the deposit
-- ============================================================================
-- 05_PROJECT_WORKFLOW_SPEC.md's MILESTONE_APPROVED row: "DB: may unlock the
-- next milestone's invoice." fn_respond_to_milestone (migration 0021) never
-- did this — confirmed by grep (no `insert into invoices` anywhere outside
-- fn_respond_to_quote's single deposit-invoice insert) and by the same
-- walkthrough above. There is also no "locked" invoice status in the
-- invoices CHECK (issued|partially_paid|paid|void) for a pre-created-but-
-- inactive row to occupy, so "unlock" is read here as "the row starts
-- existing at this point," matching how the deposit invoice itself already
-- works (it doesn't exist until APPROVED either).
--
-- This still leaves milestone 1 unaccounted for — 05's own MILESTONE_APPROVED
-- row only describes unlocking the *next* milestone's invoice, and its
-- IN_PROGRESS row explicitly says "no project-level DB change beyond entry,"
-- which reads as a genuine spec gap (no document says what creates milestone
-- 1's invoice) rather than a contradiction to resolve either doc's favor
-- over the other. Per CONTINUATION_HANDOFF.md's explicit instruction for
-- exactly this situation ("use good, modern product/UX judgment and build
-- it"): milestone 1's invoice is created at the moment its deposit-gated
-- prerequisite actually clears — inside fn_verify_payment, right after a
-- successful DEPOSIT_PENDING -> IN_PROGRESS auto-transition — rather than
-- inside fn_transition_project_status itself, keeping the new logic inside
-- the Phase-4-owned function (fn_verify_payment is named as Phase 4's own
-- file in the blueprint) instead of touching the generic state-machine
-- function's core transition semantics. This also mirrors 08's own commercial-
-- chain diagram, where "Work Unlocks (IN_PROGRESS)" is immediately followed
-- by "Milestone Delivered" with no separate invoicing step named in between.
create or replace function fn_verify_payment(p_payment_id uuid, p_verifier_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
  v_org_id uuid;
  v_project record;
  v_invoice_id uuid;
  v_transitioned boolean;
begin
  select status, organization_id into v_status, v_org_id from payments where id = p_payment_id for update;

  if v_status is null then
    raise exception 'payment % not found', p_payment_id using errcode = 'P0002';
  end if;

  -- Idempotent: a second verify is a safe no-op, never a double-count
  -- (03_API_CONTRACTS.md §5 — surfaced by the API layer as a 409, not an error here).
  if v_status = 'verified' then
    return;
  end if;

  if v_status <> 'submitted' then
    raise exception 'payment % is % — only a submitted payment can be verified', p_payment_id, v_status
      using errcode = '23514';
  end if;

  update payments set status = 'verified', verified_at = now(), verified_by = p_verifier_id
  where id = p_payment_id;

  -- Recompute every invoice this payment is (already) allocated against, now
  -- that those allocations count (section 2 above). Allocation may happen
  -- before or after verification (neither route enforces an order) — either
  -- way, verification is the point at which an allocation starts counting
  -- toward an invoice's paid amount.
  for v_invoice_id in
    select distinct invoice_id from payment_allocations
    where payment_id = p_payment_id and invoice_id is not null
  loop
    perform fn_recompute_invoice_status(v_invoice_id);
  end loop;

  -- Auto-transition any DEPOSIT_PENDING project this payment's allocations fully cover
  -- (Invariant 5 — the transition itself re-validates, this is just the trigger point).
  for v_project in
    select distinct pr.id, pr.status
    from payment_allocations pa
    join invoices i on i.id = pa.invoice_id
    join projects pr on pr.id = i.project_id
    where pa.payment_id = p_payment_id and pr.status = 'deposit_pending'
  loop
    v_transitioned := false;
    begin
      perform fn_transition_project_status(v_project.id, 'in_progress', p_verifier_id, 'deposit payment verified');
      v_transitioned := true;
    exception when others then
      -- Deposit not yet fully allocated by this single payment (partial payment
      -- scenario) — not an error, just not yet eligible. Swallow and continue.
      null;
    end;

    if v_transitioned then
      -- Section 3: unlock milestone 1's invoice now that work has actually started.
      insert into invoices (project_id, milestone_id, amount, currency, status, due_at)
      select m.project_id, m.id, m.amount, i0.currency, 'issued', now() + interval '7 days'
      from milestones m
      join invoices i0 on i0.project_id = m.project_id and i0.milestone_id is null  -- the deposit invoice, for its currency
      where m.project_id = v_project.id and m.sequence = 1
        and not exists (select 1 from invoices where milestone_id = m.id)
      limit 1;
    end if;
  end loop;
end;
$$;

-- fn_respond_to_milestone: unlock the *next* milestone's invoice on approval,
-- per 05's MILESTONE_APPROVED row, using the same currency source and shape.
create or replace function fn_respond_to_milestone(
  p_milestone_id uuid,
  p_actor_id uuid,
  p_decision text, -- 'approve' | 'request_revision' | 'dispute'
  p_comment text default null
) returns void
language plpgsql security definer set search_path = public as $$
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
$$;

-- ============================================================================
-- 4. Milestones were never created anywhere — and the reconciliation check
--    02_DATABASE_SPEC.md §7 / 08_PAYMENT_COMMERCIAL_SPEC.md §3 both require
--    ("validated at quote-acceptance time by a dedicated check") was never
--    built either. This surfaced walking Checkpoint E for real: with no
--    creation path, the ONLY way to give a project a milestone was a raw
--    INSERT — which is precisely what Checkpoint E/the phase DoD ("purely
--    via API calls") exists to catch. Neither 03_API_CONTRACTS.md §6 nor
--    the blueprint's own Milestones row name a creation endpoint — this
--    wasn't a table either Phase 3 (whose row lists quotes/quote_versions/
--    quote_items/contracts/contract_versions, not milestones) or Phase 4
--    (which only names the act-on-an-existing-milestone endpoints) was ever
--    actually assigned. Treated as a genuine cross-phase gap per
--    CONTINUATION_HANDOFF.md's instruction, picked up here because Phase
--    4's own checkpoint is the one that cannot be honestly walked without
--    it. Milestone creation itself is a thin insert from the app layer
--    (POST /api/quotes, src/app/api/quotes/route.ts, alongside quote_items
--    — the schema is project-scoped so a redrafted quote replaces the
--    project's milestone set; see that route's own comment for why that's
--    safe); the one piece that has to live in the DB is the reconciliation
--    check both spec documents call out by name, added here to the one
--    function that both docs name as where it belongs.
--
-- This does touch fn_respond_to_quote, authored under Phase 3 and already
-- pgTAP-covered there — the narrow exception in PHASE_GATE_PROTOCOL.md §1
-- applies: a real, spec-named, currently-missing validation in a function
-- Phase 4's own work directly depends on (accepting a quote with no
-- reconciled milestones is exactly the state Phase 4 needs never to be
-- reachable), not an unrelated rewrite. Logged against Phase 3's ledger row
-- per that same section. Every other line of fn_respond_to_quote below is
-- unchanged from migration 0032.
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
$$;

-- create or replace preserves the existing EXECUTE revocation from 0028
-- (REVOKE is not undone by redefining a function's body), but stated
-- explicitly and re-applied here for the same reason 0032 restated it.
revoke execute on function fn_respond_to_quote(uuid, uuid, text, int) from anon, authenticated;
