-- ============================================================================
-- Phase 10 (hardening) — F-15: nothing stopped scope being changed after a quote was accepted.
--
-- Invariant 13: "No paid work outside an approved scope begins without a change_requests record reaching an
-- approved state first. Enforced by ... the fact that milestone/quote amounts are immutable per Invariant 9 —
-- there is no schema path to 'just add work' without a change record."  That path existed:
--
--   * Migration 0015 revoked UPDATE on milestones/invoices/contracts/quotes from `authenticated`, which stops
--     editing an amount in place — but INSERT and DELETE were untouched, and the team-wide `*_write ALL
--     fn_is_team()` policies allowed both. Demonstrated as a real `authenticated` ENGINEER (the
--     lowest-privilege team role) against a project whose quote was already accepted: INSERT of a new
--     "EXTRA" milestone succeeded, DELETE of an accepted milestone succeeded, INSERT of an invoice succeeded.
--   * POST /api/quotes (admin client, so RLS never applies) deletes and re-inserts ALL of a project's
--     milestones whenever a quote is submitted with milestones; its comment asserts this is "only possible
--     pre-acceptance" but nothing checked it.
--
-- Fix, in two layers (Invariant 0):
--   1. A trigger on milestones that holds for EVERY caller including service_role: once any quote version for
--      the project is accepted the scope is LOCKED — no INSERT, no DELETE, no change to amount or project_id.
--      The only way through is an APPROVED change_requests row for that project, named by the transaction-
--      local setting `app.approved_change_request_id` (a future "apply change request" function sets it).
--      Naming an id is not enough on its own: the trigger re-reads change_requests and requires
--      status = 'approved' AND the same project, so the setting cannot be used to fabricate approval.
--      Non-financial columns (status, delivered_at, client_response, reminders…) stay writable: the delivery
--      workflow must keep working after acceptance.
--   2. The team-wide direct-write policies on milestones, invoices, contracts and quotes are removed. The
--      application writes these tables only through the service-role client (verified by grep of src/), so
--      this removes the PostgREST write surface without affecting any route. SELECT policies are separate and
--      untouched.
-- ============================================================================

create or replace function fn_project_scope_locked(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from quote_versions qv
    join quotes q on q.id = qv.quote_id
    where q.project_id = p_project_id and qv.accepted_at is not null
  );
$$;

create or replace function trg_fn_lock_milestone_scope()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_project uuid;
  v_cr_text text := nullif(current_setting('app.approved_change_request_id', true), '');
begin
  -- Which project's scope does this row touch? (UPDATE may move a row between projects: check both.)
  if tg_op = 'INSERT' then
    v_project := new.project_id;
  elsif tg_op = 'DELETE' then
    v_project := old.project_id;
  else
    -- UPDATE: only the scope-defining columns matter; delivery-workflow columns remain writable.
    if new.amount is not distinct from old.amount and new.project_id is not distinct from old.project_id then
      return new;
    end if;
    v_project := old.project_id;
    if new.project_id is distinct from old.project_id and fn_project_scope_locked(new.project_id)
       and not exists (select 1 from change_requests cr where cr.id::text = v_cr_text and cr.project_id = new.project_id and cr.status = 'approved') then
      raise exception 'project % scope is locked (accepted quote); changes require an approved change request', new.project_id
        using errcode = '23514';
    end if;
  end if;

  if fn_project_scope_locked(v_project) then
    if exists (
      select 1 from change_requests cr
      where cr.id::text = v_cr_text and cr.project_id = v_project and cr.status = 'approved'
    ) then
      return coalesce(new, old);
    end if;
    raise exception 'project % scope is locked (accepted quote); changes require an approved change request', v_project
      using errcode = '23514';
  end if;

  return coalesce(new, old);
end;
$$;

-- Not callable by end users (see 0038); service_role gets it explicitly like every other definer function.
revoke execute on function fn_project_scope_locked(uuid) from public, anon, authenticated;
grant execute on function fn_project_scope_locked(uuid) to service_role;

drop trigger if exists trg_lock_milestone_scope on milestones;
create trigger trg_lock_milestone_scope
  before insert or delete or update on milestones
  for each row execute function trg_fn_lock_milestone_scope();

-- Part 2: remove the direct team WRITE surface (the app uses service_role for all of these)...
drop policy if exists milestones_team_write on milestones;
drop policy if exists invoices_write on invoices;
drop policy if exists contracts_write on contracts;
drop policy if exists quotes_write on quotes;

-- ...but keep the team's READ access. Those `FOR ALL USING (fn_is_team())` policies were ALSO the only
-- thing letting a team member see a project they are not explicitly assigned to: the separate *_read
-- policies use fn_is_project_accessible(), which means "client-org member OR assigned project member",
-- NOT "any team member". Dropping the ALL policies alone would have silently blinded unassigned team
-- members and founders on the team/owner dashboards. (Caught by pgTAP 28, not by the earlier suite.)
drop policy if exists milestones_team_read on milestones;
drop policy if exists invoices_team_read on invoices;
drop policy if exists contracts_team_read on contracts;
drop policy if exists quotes_team_read on quotes;
create policy milestones_team_read on milestones for select using (fn_is_team());
create policy invoices_team_read   on invoices   for select using (fn_is_team());
create policy contracts_team_read  on contracts  for select using (fn_is_team());
create policy quotes_team_read     on quotes     for select using (fn_is_team());
