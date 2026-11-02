-- pgTAP test: Phase 5 (Files) session.
--
-- 1. Regression test for the files_read `file_access` correlation bug
--    (migration 0036): before that fix, a grantee with a real, correctly
--    inserted file_access row still got 0 rows back — identical to a
--    stranger. This is the single most important assertion in this file;
--    everything else in the file_access mechanism depends on it.
-- 2. fn_reconcile_file_lifecycle (migration 0035): all four directions.
-- 3. manage_files permission (migration 0035): who actually has it.
begin;
select plan(14);

insert into auth.users (id, email) values
  ('19000000-0000-0000-0000-000000000001', 'uploader@test'),
  ('19000000-0000-0000-0000-000000000002', 'direct-grantee@test'),
  ('19000000-0000-0000-0000-000000000003', 'stranger@test'),
  ('19000000-0000-0000-0000-000000000004', 'org-grantee-member@test'),
  ('19000000-0000-0000-0000-000000000005', 'other-org-member@test'),
  ('19000000-0000-0000-0000-000000000006', 'founder@test'),
  ('19000000-0000-0000-0000-000000000007', 'admin@test'),
  ('19000000-0000-0000-0000-000000000008', 'engineer@test'),
  ('19000000-0000-0000-0000-000000000009', 'client@test'),
  ('19000000-0000-0000-0000-00000000000a', 'owner@test');

-- Invariant 2: founder-tier user_roles grants require approved_by = the
-- current owner. Bootstrap a dedicated owner user for that purpose only.
select fn_grant_owner('19000000-0000-0000-0000-00000000000a', null);

insert into organizations (id, name, kind) values
  ('19000000-0000-0000-0000-0000000000a1', 'Org Grantee', 'client'),
  ('19000000-0000-0000-0000-0000000000a2', 'Org Other', 'client');
insert into organization_members (organization_id, user_id, org_role) values
  ('19000000-0000-0000-0000-0000000000a1', '19000000-0000-0000-0000-000000000004', 'org_admin'),
  ('19000000-0000-0000-0000-0000000000a2', '19000000-0000-0000-0000-000000000005', 'org_admin');

-- roles table already seeded (migration 0014); attach this test's users.
insert into user_roles (user_id, role_id, approved_by)
  select '19000000-0000-0000-0000-000000000006', id, '19000000-0000-0000-0000-00000000000a' from roles where key = 'founder';
insert into user_roles (user_id, role_id)
  select '19000000-0000-0000-0000-000000000007', id from roles where key = 'admin';
insert into user_roles (user_id, role_id)
  select '19000000-0000-0000-0000-000000000008', id from roles where key = 'engineer';
-- '19...009' (client) deliberately gets no role row, mirroring 0014's own
-- "'client' intentionally receives zero role_permissions rows" comment.

-- ============================================================================
-- 1. file_access grant correlation fix (migration 0036)
-- ============================================================================
insert into files (id, storage_key, category, lifecycle_state, uploaded_by) values
  ('19000000-0000-0000-0000-0000000000f1', 'message_attachment/19-direct-grant', 'message_attachment', 'active', '19000000-0000-0000-0000-000000000001'),
  ('19000000-0000-0000-0000-0000000000f2', 'milestone_deliverable/19-org-grant', 'milestone_deliverable', 'active', '19000000-0000-0000-0000-000000000001');

insert into file_access (file_id, grantee_user_id, granted_by) values
  ('19000000-0000-0000-0000-0000000000f1', '19000000-0000-0000-0000-000000000002', '19000000-0000-0000-0000-000000000001');
insert into file_access (file_id, grantee_organization_id, granted_by) values
  ('19000000-0000-0000-0000-0000000000f2', '19000000-0000-0000-0000-0000000000a1', '19000000-0000-0000-0000-000000000001');

set session authorization authenticated;

select set_config('app.current_user_id', '19000000-0000-0000-0000-000000000002', false);
select is(
  (select count(*)::int from files where id = '19000000-0000-0000-0000-0000000000f1'),
  1,
  'a user with a direct file_access grant (grantee_user_id) can now see the file — this returned 0 before migration 0036'
);

select set_config('app.current_user_id', '19000000-0000-0000-0000-000000000003', false);
select is(
  (select count(*)::int from files where id = '19000000-0000-0000-0000-0000000000f1'),
  0,
  'a stranger with no grant still cannot see it — the fix did not turn files_read into fn_is_team()-only access'
);

select set_config('app.current_user_id', '19000000-0000-0000-0000-000000000004', false);
select is(
  (select count(*)::int from files where id = '19000000-0000-0000-0000-0000000000f2'),
  1,
  'a member of the GRANTED organization can see the file via the org-grant path'
);

select set_config('app.current_user_id', '19000000-0000-0000-0000-000000000005', false);
select is(
  (select count(*)::int from files where id = '19000000-0000-0000-0000-0000000000f2'),
  0,
  'a member of a DIFFERENT organization cannot see it — cross-org isolation holds through the fixed policy'
);

reset session authorization;

-- ============================================================================
-- 2. manage_files permission (migration 0035)
-- ============================================================================
select set_config('app.current_user_id', '19000000-0000-0000-0000-000000000006', false);
select ok(
  (select fn_has_permission('manage_files', '19000000-0000-0000-0000-000000000006')),
  'founder has manage_files (granted explicitly, not assumed via the 0014 cross-join)'
);
select ok(
  (select fn_has_permission('manage_files', '19000000-0000-0000-0000-000000000007')),
  'admin has manage_files'
);
select ok(
  not (select fn_has_permission('manage_files', '19000000-0000-0000-0000-000000000008')),
  'engineer does NOT have manage_files (broader than the "owner, founder, or admin" the API contract names)'
);
select ok(
  not (select fn_has_permission('manage_files', '19000000-0000-0000-0000-000000000009')),
  'client does NOT have manage_files'
);

-- ============================================================================
-- 3. fn_reconcile_file_lifecycle (migration 0035) — all four directions
-- ============================================================================
insert into files (id, storage_key, category, lifecycle_state, uploaded_by) values
  ('19000000-0000-0000-0000-0000000000d1', 'payment_evidence/19-active-missing', 'payment_evidence', 'active', '19000000-0000-0000-0000-000000000001'),
  ('19000000-0000-0000-0000-0000000000d2', 'payment_evidence/19-sched-still-present', 'payment_evidence', 'scheduled_for_deletion', '19000000-0000-0000-0000-000000000001'),
  ('19000000-0000-0000-0000-0000000000d3', 'payment_evidence/19-deleted-still-present', 'payment_evidence', 'deleted', '19000000-0000-0000-0000-000000000001'),
  ('19000000-0000-0000-0000-0000000000d4', 'payment_evidence/19-sched-now-gone', 'payment_evidence', 'scheduled_for_deletion', '19000000-0000-0000-0000-000000000001'),
  ('19000000-0000-0000-0000-0000000000d5', 'payment_evidence/19-untouched-active', 'payment_evidence', 'active', '19000000-0000-0000-0000-000000000001');

-- Confirmed-present set: d2, d3, d5 (d1 and d4 are NOT in it, i.e. gone from R2).
select results_eq(
  $$ select storage_key, issue from fn_reconcile_file_lifecycle(
       array['payment_evidence/19-sched-still-present','payment_evidence/19-deleted-still-present','payment_evidence/19-untouched-active']
     ) where storage_key like 'payment_evidence/19-%' order by storage_key $$,
  $$ values
      ('payment_evidence/19-active-missing', 'active_row_missing_object'),
      ('payment_evidence/19-deleted-still-present', 'deleted_object_still_present'),
      ('payment_evidence/19-sched-now-gone', 'scheduled_deletion_completed'),
      ('payment_evidence/19-sched-still-present', 'scheduled_deletion_object_still_present') $$,
  'all four directions reported correctly in one pass: active+missing, deleted+still-present, scheduled+now-gone, scheduled+still-present'
);

select is(
  (select lifecycle_state::text from files where id = '19000000-0000-0000-0000-0000000000d1'),
  'deleted',
  'direction 1: active row with a missing object is transitioned to deleted'
);
select is(
  (select lifecycle_state::text from files where id = '19000000-0000-0000-0000-0000000000d2'),
  'scheduled_for_deletion',
  'direction 2 is read-only: a scheduled_for_deletion row that is still present is reported but NOT state-changed here (the caller re-triggers the R2 delete, not this function)'
);
select is(
  (select lifecycle_state::text from files where id = '19000000-0000-0000-0000-0000000000d3'),
  'deleted',
  'direction 2 read-only also applies to already-deleted rows: state stays deleted (unchanged), only reported'
);
select is(
  (select lifecycle_state::text from files where id = '19000000-0000-0000-0000-0000000000d4'),
  'deleted',
  'direction 3: scheduled_for_deletion + now-confirmed-gone completes the transition to deleted'
);
select is(
  (select lifecycle_state::text from files where id = '19000000-0000-0000-0000-0000000000d5'),
  'active',
  'an active row whose object IS confirmed present is left untouched'
);

select * from finish();
rollback;
