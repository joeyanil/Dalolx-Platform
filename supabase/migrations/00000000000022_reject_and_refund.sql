-- Phase 4 remainder. Invariant 14: refunds are never automatic —
-- fn_issue_refund is the only path, requires approved_by, and the calling
-- route additionally requires a verified reauthentication step-up token
-- (04_AUTH_SECURITY_SPEC.md §6) before ever calling this function — enforced
-- at the route layer (requireStepUp), not duplicated here, since step-up
-- tokens are a session-adjacent concept the DB layer doesn't model.

create or replace function fn_reject_payment(p_payment_id uuid, p_actor_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status text;
begin
  select status into v_status from payments where id = p_payment_id for update;
  if v_status is null then
    raise exception 'payment % not found', p_payment_id using errcode = 'P0002';
  end if;
  if v_status <> 'submitted' then
    raise exception 'payment % is % — only a submitted payment can be rejected', p_payment_id, v_status
      using errcode = '23514';
  end if;

  update payments set status = 'rejected', rejected_reason = p_reason where id = p_payment_id;
end;
$$;

create or replace function fn_issue_refund(
  p_payment_id uuid,
  p_amount numeric,
  p_reason text,
  p_approved_by uuid
) returns uuid
language plpgsql security definer set search_path = public as $$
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
$$;
