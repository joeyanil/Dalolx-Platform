-- 02_DATABASE_SPEC.md §13. This migration is where most of 00_SYSTEM_INVARIANTS.md
-- actually becomes enforceable rather than merely documented. Every function here
-- is SECURITY DEFINER and is the SOLE path to the mutation it performs — no route
-- handler issues the equivalent raw UPDATE (05_PROJECT_WORKFLOW_SPEC.md, line 1).

-- ============================================================================
-- 1. Project state machine (05_PROJECT_WORKFLOW_SPEC.md §2 — verbatim source of truth)
-- ============================================================================

-- A real data table, not logic buried in a function body, so the transition set
-- stays inspectable/query-able and is genuinely "referenced, not re-derived"
-- by anything that needs to know the allowed edges (05 §2's own framing).
create table project_status_transitions (
  from_status project_status not null,
  to_status project_status not null,
  primary key (from_status, to_status)
);

insert into project_status_transitions (from_status, to_status) values
  ('submitted','under_review'), ('submitted','cancelled'),
  ('under_review','consultation'), ('under_review','quote_sent'), ('under_review','cancelled'),
  ('consultation','quote_sent'), ('consultation','cancelled'),
  ('quote_sent','awaiting_approval'), ('quote_sent','consultation'),
  ('awaiting_approval','approved'), ('awaiting_approval','consultation'), ('awaiting_approval','cancelled'),
  ('approved','deposit_pending'),
  ('deposit_pending','in_progress'), ('deposit_pending','on_hold'),
  ('in_progress','milestone_review'), ('in_progress','on_hold'), ('in_progress','disputed'), ('in_progress','cancelled'),
  ('milestone_review','milestone_approved'), ('milestone_review','revision_requested'), ('milestone_review','disputed'),
  ('revision_requested','in_progress'),
  ('milestone_approved','in_progress'), ('milestone_approved','completed'),
  ('completed','closed');
-- on_hold -> <resume_state> and disputed -> <resume_state> are intentionally NOT
-- static rows here (the target depends on projects.resume_state, set dynamically
-- when the project entered that state) — handled as a special case in the function
-- below, exactly as 05 §2 describes them. on_hold->cancelled and disputed->cancelled
-- ARE static and included next:
insert into project_status_transitions (from_status, to_status) values
  ('on_hold','cancelled'), ('disputed','cancelled');

create or replace function fn_transition_project_status(
  p_project_id uuid,
  p_new_status project_status,
  p_actor_id uuid,
  p_reason text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current project_status;
  v_resume_state project_status;
  v_deposit_invoice_id uuid;
  v_deposit_allocated numeric(19,4);
  v_deposit_amount numeric(19,4);
  v_unapproved_milestones int;
begin
  select status, resume_state into v_current, v_resume_state
  from projects where id = p_project_id for update;

  if v_current is null then
    raise exception 'project % not found', p_project_id using errcode = 'P0002';
  end if;

  -- Dynamic resume-state edges for the two paused states.
  if v_current in ('on_hold','disputed') then
    if p_new_status <> v_resume_state and p_new_status <> 'cancelled' then
      raise exception 'invalid transition % -> % (allowed: resume to %, or cancelled)',
        v_current, p_new_status, v_resume_state using errcode = '23514';
    end if;
  else
    if not exists (
      select 1 from project_status_transitions
      where from_status = v_current and to_status = p_new_status
    ) then
      raise exception 'invalid transition % -> % — rejected, no state change (05_PROJECT_WORKFLOW_SPEC.md §2)',
        v_current, p_new_status using errcode = '23514';
    end if;
  end if;

  -- Invariant 5: DEPOSIT_PENDING -> IN_PROGRESS is payment-gated, re-checked HERE,
  -- not merely assumed because a caller invoked this function.
  if v_current = 'deposit_pending' and p_new_status = 'in_progress' then
    select id, amount into v_deposit_invoice_id, v_deposit_amount
    from invoices where project_id = p_project_id order by created_at asc limit 1;

    select coalesce(sum(pa.amount), 0) into v_deposit_allocated
    from payment_allocations pa
    join payments p on p.id = pa.payment_id
    where pa.invoice_id = v_deposit_invoice_id and p.status = 'verified';

    if v_deposit_invoice_id is null or v_deposit_allocated < v_deposit_amount then
      raise exception 'deposit not fully verified (% of % allocated) — IN_PROGRESS refused (Invariant 5)',
        v_deposit_allocated, v_deposit_amount using errcode = '23514';
    end if;
  end if;

  -- Invariant 6: MILESTONE_APPROVED -> COMPLETED re-validates full payment +
  -- all-milestones-approved server-side at the moment of transition.
  if v_current = 'milestone_approved' and p_new_status = 'completed' then
    select count(*) into v_unapproved_milestones
    from milestones where project_id = p_project_id and status <> 'approved';

    if v_unapproved_milestones > 0 then
      raise exception '% milestone(s) not yet approved — COMPLETED refused (Invariant 6)',
        v_unapproved_milestones using errcode = '23514';
    end if;

    if exists (
      select 1 from invoices where project_id = p_project_id and status not in ('paid')
    ) then
      raise exception 'unpaid invoice(s) remain — COMPLETED refused (Invariant 6)' using errcode = '23514';
    end if;
  end if;

  update projects
    set status = p_new_status,
        updated_at = now(),
        resume_state = case when p_new_status in ('on_hold','disputed') then v_current else null end,
        waiting_on = case when p_new_status in ('on_hold','disputed') then waiting_on else null end
    where id = p_project_id;

  insert into project_status_history (project_id, from_status, to_status, actor_id, reason)
  values (p_project_id, v_current, p_new_status, p_actor_id, p_reason);
end;
$$;

-- ============================================================================
-- 2. Payment verification (Invariants 4, 5) — the ONLY path to payments.status='verified'
-- ============================================================================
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
  v_invoice record;
  v_allocated numeric(19,4);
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

  -- Auto-transition any DEPOSIT_PENDING project this payment's allocations fully cover
  -- (Invariant 5 — the transition itself re-validates, this is just the trigger point).
  for v_project in
    select distinct pr.id, pr.status
    from payment_allocations pa
    join invoices i on i.id = pa.invoice_id
    join projects pr on pr.id = i.project_id
    where pa.payment_id = p_payment_id and pr.status = 'deposit_pending'
  loop
    begin
      perform fn_transition_project_status(v_project.id, 'in_progress', p_verifier_id, 'deposit payment verified');
    exception when others then
      -- Deposit not yet fully allocated by this single payment (partial payment
      -- scenario) — not an error, just not yet eligible. Swallow and continue.
      null;
    end;
  end loop;
end;
$$;

-- ============================================================================
-- 3. Owner grant (Invariant 1) — the ONLY write path to system_owners
-- ============================================================================
create or replace function fn_grant_owner(p_new_owner_user_id uuid, p_granted_by uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_owner uuid;
  v_row_count int;
begin
  select count(*) into v_row_count from system_owners;

  if v_row_count = 0 then
    -- Bootstrap path — only usable once, only by a migration/seed context, never
    -- by application code post-launch (Phase 11 DoD checks this).
    insert into system_owners (user_id, granted_by, bootstrap) values (p_new_owner_user_id, null, true);
    return;
  end if;

  select user_id into v_current_owner from system_owners order by granted_at desc limit 1;

  if p_granted_by is distinct from v_current_owner then
    raise exception 'only the current owner (%) may transfer ownership', v_current_owner
      using errcode = '42501';
  end if;

  insert into system_owners (user_id, granted_by, bootstrap) values (p_new_owner_user_id, p_granted_by, false);
  -- Prior row is retained (append-only history of who has held ownership), but
  -- "current owner" is always the most recently granted_at row — RLS/queries in
  -- migration 0013 and src/server/auth/owner.ts must always order by granted_at desc.
end;
$$;

-- ============================================================================
-- 4. File lifecycle reconciliation (Invariant 17) — DB-side half of the job.
-- Postgres cannot reach R2 directly; the Worker job lists the bucket and passes
-- the confirmed-existing keys here. This function only does the DB-side compare.
-- ============================================================================
create or replace function fn_reconcile_file_lifecycle(p_confirmed_active_keys text[])
returns table(storage_key text, issue text)
language plpgsql
security definer
set search_path = public
as $$
begin
  -- 'active' rows whose object is NOT in R2's confirmed list => drifted, flag them.
  return query
    update files f
    set lifecycle_state = 'deleted', updated_at = now()
    where f.lifecycle_state = 'active'
      and f.storage_key <> all (p_confirmed_active_keys)
    returning f.storage_key, 'active_row_missing_object'::text;

  -- 'pending' rows older than 24h that never completed => stale upload, clean up.
  return query
    update files f
    set lifecycle_state = 'deleted', updated_at = now()
    where f.lifecycle_state = 'pending'
      and f.created_at < now() - interval '24 hours'
    returning f.storage_key, 'pending_never_completed'::text;
end;
$$;

-- ============================================================================
-- 5. Immutability triggers (Invariants 4, 9, 10, 11)
-- ============================================================================
create or replace function trg_fn_lock_verified_payment() returns trigger
language plpgsql as $$
begin
  if OLD.status = 'verified' then
    raise exception 'payment % is verified and immutable (Invariant 4)', OLD.id using errcode = '23514';
  end if;
  return NEW;
end;
$$;
create trigger trg_lock_verified_payment
  before update or delete on payments
  for each row execute function trg_fn_lock_verified_payment();

create or replace function trg_fn_lock_accepted_quote_version() returns trigger
language plpgsql as $$
begin
  if OLD.accepted_at is not null then
    raise exception 'quote_version % is accepted and immutable (Invariant 9)', OLD.id using errcode = '23514';
  end if;
  return NEW;
end;
$$;
create trigger trg_lock_accepted_quote_version
  before update or delete on quote_versions
  for each row execute function trg_fn_lock_accepted_quote_version();

create or replace function trg_fn_lock_accepted_contract_version() returns trigger
language plpgsql as $$
begin
  if OLD.state = 'accepted' then
    raise exception 'contract_version % is accepted and immutable (Invariant 10)', OLD.id using errcode = '23514';
  end if;
  return NEW;
end;
$$;
create trigger trg_lock_accepted_contract_version
  before update or delete on contract_versions
  for each row execute function trg_fn_lock_accepted_contract_version();

-- The single most important trigger in the schema: fires regardless of role,
-- INCLUDING a service-role connection that bypasses RLS entirely by Supabase's
-- own design. RLS (migration 0013) is what stops normal users; this is what
-- stops a bug in trusted server code from ever mutating an audit record
-- (Invariant 11 — "not enforced in exactly one layer" applied to its own audit log).
create or replace function trg_fn_audit_log_readonly() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_logs is append-only — no UPDATE or DELETE, ever, for any role (Invariant 11)'
    using errcode = '23514';
end;
$$;
create trigger trg_audit_log_readonly
  before update or delete on audit_logs
  for each row execute function trg_fn_audit_log_readonly();

-- ============================================================================
-- 6. Founder-equality guard (Invariant 2)
-- ============================================================================
create or replace function trg_fn_founder_approval_required() returns trigger
language plpgsql as $$
declare
  v_role_key text;
  v_current_owner uuid;
begin
  select key into v_role_key from roles where id = NEW.role_id;

  if v_role_key = 'founder' then
    if NEW.approved_by is null then
      raise exception 'founder-tier role grants require approved_by (Invariant 2)' using errcode = '23514';
    end if;
    select user_id into v_current_owner from system_owners order by granted_at desc limit 1;
    if NEW.approved_by is distinct from v_current_owner then
      raise exception 'founder-tier grants must be approved by the current owner (Invariant 2)'
        using errcode = '42501';
    end if;
  end if;
  return NEW;
end;
$$;
create trigger trg_founder_approval_required
  before insert on user_roles
  for each row execute function trg_fn_founder_approval_required();
