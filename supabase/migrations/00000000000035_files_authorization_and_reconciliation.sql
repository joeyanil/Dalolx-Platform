-- Phase 5 (Files).
--
-- ============================================================================
-- 1. `manage_files` permission — gates DELETE /api/files/:id
--    (03_API_CONTRACTS.md §8: "owner, founder, or admin"). The existing
--    `files_update` RLS policy (migration 0013) is deliberately broader —
--    `fn_is_team() or uploaded_by = auth.uid()` — because it also has to
--    cover the uploader completing their own upload and any team member
--    updating metadata; DELETE needs a narrower gate than that, enforced
--    at the route layer the same way every other privileged mutation in
--    this app is (fn_has_permission, not a raw fn_is_team() check).
--
--    Granted to 'founder' and 'admin' EXPLICITLY below, not left to the
--    "founder already has every permission via 0014's cross-join" pattern
--    a later migration (0024, moderate_messages) relied on — that
--    cross-join only ran once, against whatever `permissions` rows existed
--    at 0014's execution time; any permission created afterward (this one
--    included) is not retroactively granted to founder by it. (0024's own
--    grant to 'admin'/'project_manager' only, skipping 'founder', reads
--    like it fell into exactly this trap — flagged in the Phase 6 ledger
--    row for that session to check, not fixed here: Phase 5 does not
--    depend on messaging's moderate_messages permission.)
--    "owner" (system_owners) is not a `roles` row at all and is checked
--    separately via fn_is_owner() at the route layer.
-- ============================================================================
insert into permissions (key, description) values
  ('manage_files', 'Delete/manage any file (DELETE /api/files/:id); not the upload/update path, which stays on files_update RLS')
on conflict (key) do nothing;

insert into role_permissions (role_id, permission_id)
select r.id, p.id from roles r cross join permissions p
where p.key = 'manage_files' and r.key in ('founder', 'admin')
on conflict do nothing;

-- ============================================================================
-- 2. fn_reconcile_file_lifecycle — now bidirectional, per 07_FILE_STORAGE_SPEC
--    §6 and Invariant 17 (00_SYSTEM_INVARIANTS.md: "a mismatch (DB says
--    deleted, object still exists, or vice versa) is detected and resolved
--    by a scheduled job, never silently ignored"). Before this migration the
--    function only ever covered one direction (DB says active, object
--    gone); the "DB says deleted/scheduled_for_deletion but the object is
--    still there" direction the spec names explicitly did not exist, and
--    could not have, since `scheduled_for_deletion` itself did not exist
--    until migration 0034.
--
--    Postgres cannot reach R2 directly (unchanged from the original
--    comment this replaces): the Worker job lists the bucket and passes
--    the confirmed-present keys here. This function is the DB-side compare
--    only; issuing an actual R2 DeleteObjectCommand for a row this
--    function flags as "still present when it shouldn't be" is the
--    caller's job (src/server/jobs/orphan-reconciliation.ts) — right for a
--    background job, wrong for this function to attempt even if it could
--    reach the network, since retrying a failed delete needs the object
--    to still show up as "still present" on the NEXT pass too.
create or replace function fn_reconcile_file_lifecycle(p_confirmed_active_keys text[])
returns table(storage_key text, issue text)
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Direction 1: 'active' rows whose object is NOT in R2's confirmed list.
  -- Should never happen under normal operation; always genuine drift.
  return query
    update files f
    set lifecycle_state = 'deleted', updated_at = now()
    where f.lifecycle_state = 'active'
      and f.storage_key <> all (p_confirmed_active_keys)
    returning f.storage_key, 'active_row_missing_object'::text;

  -- Direction 2 (new): 'scheduled_for_deletion' or already-'deleted' rows
  -- whose object IS still in R2's confirmed list — read-only report, no
  -- state change here. The caller re-triggers the R2 delete for both; only
  -- the already-'deleted' case is treated as alert-worthy by the caller,
  -- since 'scheduled_for_deletion' + still-present is the expected,
  -- ordinary state until the delete (ours or R2's own lifecycle rule)
  -- actually runs.
  return query
    select f.storage_key,
      case when f.lifecycle_state = 'deleted'
        then 'deleted_object_still_present'
        else 'scheduled_deletion_object_still_present'
      end::text
    from files f
    where f.lifecycle_state in ('scheduled_for_deletion', 'deleted')
      and f.storage_key = any (p_confirmed_active_keys);

  -- Direction 3 (new): 'scheduled_for_deletion' rows whose object is now
  -- confirmed gone — the delete (ours or R2's lifecycle rule) succeeded;
  -- complete the transition the DELETE route started.
  return query
    update files f
    set lifecycle_state = 'deleted', updated_at = now()
    where f.lifecycle_state = 'scheduled_for_deletion'
      and f.storage_key <> all (p_confirmed_active_keys)
    returning f.storage_key, 'scheduled_deletion_completed'::text;

  -- Unchanged: stale 'pending' rows that never reached /complete. Not one
  -- of 07 §6's two named directions, but the same underlying principle.
  return query
    update files f
    set lifecycle_state = 'deleted', updated_at = now()
    where f.lifecycle_state = 'pending'
      and f.created_at < now() - interval '24 hours'
    returning f.storage_key, 'pending_never_completed'::text;
end;
$$;
