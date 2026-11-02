-- ============================================================================
-- Phase 10 (hardening) — F-14: payment and refund functions never checked WHO the actor is.
--
-- Same family as F-11 (0039). fn_verify_payment, fn_reject_payment and fn_issue_refund are
-- SECURITY DEFINER (they bypass RLS) and trusted their actor argument entirely; the only authorization
-- was the route's fn_has_permission check. Invariant 0 forbids a sensitive rule living in one place, and:
--   Invariant 4  — verification only by "an authorized team member acting through the server-side function"
--   Invariant 14 — a refund requires approval by a founder-tier or owner session
-- were therefore enforced at the route only. (0038 already stops end users calling these directly; this
-- closes the remaining case — a route bug, a new caller, or a mis-scoped service credential.)
--
-- Bodies are the live definitions with ONE check inserted after the existence lookup; nothing else
-- changed. The permission keys and tiers are exactly those the routes already require
-- (verify_payments; issue_refunds + founder/owner), so no legitimate caller is affected.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_verify_payment(p_payment_id uuid, p_verifier_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  -- Phase 10 (F-14): Invariant 4 — only "an authorized team member acting through the server-side
  -- verification function" may verify. This function trusted p_verifier_id completely; the route's
  -- permission check was the only gate. The database now requires the same permission the route does.
  if not fn_has_permission('verify_payments', p_verifier_id) then
    raise exception 'verifier lacks the verify_payments permission' using errcode = '42501';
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
$function$;

CREATE OR REPLACE FUNCTION public.fn_reject_payment(p_payment_id uuid, p_actor_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_status text;
begin
  select status into v_status from payments where id = p_payment_id for update;
  if v_status is null then
    raise exception 'payment % not found', p_payment_id using errcode = 'P0002';
  end if;
  -- Phase 10 (F-14): same permission the route requires (verify_payments); p_actor_id was never checked.
  if not fn_has_permission('verify_payments', p_actor_id) then
    raise exception 'actor lacks the verify_payments permission' using errcode = '42501';
  end if;
  if v_status <> 'submitted' then
    raise exception 'payment % is % — only a submitted payment can be rejected', p_payment_id, v_status
      using errcode = '23514';
  end if;

  update payments set status = 'rejected', rejected_reason = p_reason where id = p_payment_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.fn_issue_refund(p_payment_id uuid, p_amount numeric, p_reason text, p_approved_by uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_payment_status text;
  v_payment_amount numeric(19,4);
  v_already_refunded numeric(19,4);
  v_refund_id uuid;
begin
  select status, amount into v_payment_status, v_payment_amount from payments where id = p_payment_id;
  if v_payment_status is null then
    raise exception 'payment % not found', p_payment_id using errcode = 'P0002';
  end if;
  -- Phase 10 (F-14): Invariant 14 — a refund requires approval by a founder-tier or owner session. The
  -- refunds INSERT policy says so, but this SECURITY DEFINER function bypasses RLS and used to accept any
  -- p_approved_by. Mirror both gates the route applies.
  if not (fn_is_founder_or_owner(p_approved_by) and fn_has_permission('issue_refunds', p_approved_by)) then
    raise exception 'approver is not authorized to issue refunds' using errcode = '42501';
  end if;
  if v_payment_status <> 'verified' then
    raise exception 'only a verified payment can be refunded (current status: %)', v_payment_status using errcode = '23514';
  end if;

  select coalesce(sum(amount), 0) into v_already_refunded from refunds where payment_id = p_payment_id;
  if v_already_refunded + p_amount > v_payment_amount then
    raise exception 'refund of % would exceed the payment amount of % (already refunded: %)',
      p_amount, v_payment_amount, v_already_refunded using errcode = '23514';
  end if;

  -- approved_by NOT NULL at the column level (migration 0005) already makes
  -- an "automatic" refund unrepresentable; this function is simply the one
  -- place that INSERT is ever issued from.
  insert into refunds (payment_id, amount, reason, approved_by)
  values (p_payment_id, p_amount, p_reason, p_approved_by)
  returning id into v_refund_id;

  return v_refund_id;
end;
$function$;
