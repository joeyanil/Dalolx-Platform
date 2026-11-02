-- Found during Blocker 1 remediation, not originally on the named blocker
-- list: DALOLX_IMPLEMENTATION_BLUEPRINT.md's own testing strategy (§10)
-- claims "over-allocation rejected by a DB check," and the remediation's
-- required verification checklist explicitly requires an over-allocation
-- test — but no such check or trigger actually existed anywhere in the
-- schema. `payment_allocations.amount > 0` only constrains a single row; it
-- does not stop the sum of a payment's allocations from exceeding that
-- payment's total. This migration adds the guard the tests were always
-- supposed to be exercising.

create or replace function trg_fn_prevent_overallocation() returns trigger
language plpgsql as $$
declare
  v_payment_amount numeric(19,4);
  v_already_allocated numeric(19,4);
begin
  select amount into v_payment_amount from payments where id = NEW.payment_id;
  if v_payment_amount is null then
    raise exception 'payment % not found', NEW.payment_id using errcode = '23503';
  end if;

  select coalesce(sum(amount), 0) into v_already_allocated
  from payment_allocations
  where payment_id = NEW.payment_id
    and id is distinct from NEW.id;  -- exclude the row itself on UPDATE

  if v_already_allocated + NEW.amount > v_payment_amount then
    raise exception 'allocation of % would push payment % total allocated to % against a payment amount of % (already allocated: %) — rejected',
      NEW.amount, NEW.payment_id, (v_already_allocated + NEW.amount), v_payment_amount, v_already_allocated
      using errcode = '23514';
  end if;

  return NEW;
end;
$$;

create trigger trg_prevent_overallocation
  before insert or update on payment_allocations
  for each row execute function trg_fn_prevent_overallocation();
