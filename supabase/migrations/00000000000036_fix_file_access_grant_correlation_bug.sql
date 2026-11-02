-- Phase 5 (Files) — critical fix, found by live-fixture verification, not
-- by reading the policy text.
--
-- `files_read` (migration 0013) has read as correct on every prior review:
--
--   exists (select 1 from file_access fa where fa.file_id = id
--           and (fa.grantee_user_id = auth.uid() or fn_is_org_member(...)))
--
-- The unqualified `id` on the right of `fa.file_id = id` was meant to bind
-- to the outer `files` row being checked. It does not. `file_access` (aliased
-- `fa`) has its own primary key column also named `id` (migration 0008), and
-- standard SQL name resolution binds an unqualified column to the innermost
-- scope that has a matching name before falling back to an outer query — so
-- `id` here resolves to `fa.id`, not `files.id`. Confirmed directly from
-- `pg_policies.qual` (the actual stored/parsed expression Postgres
-- evaluates, not just a `\d` rendering): `(fa.file_id = fa.id)`.
--
-- `fa.file_id = fa.id` compares a `file_access` row's own foreign key to its
-- own primary key — two independently-generated UUIDs on the same row,
-- which are never equal by construction. So the EXISTS branch was
-- unconditionally false, for every row, always. Reproduced live: a user
-- with a real, correctly-inserted `file_access` grant (grantee_user_id
-- pointing at them) saw 0 rows for that file — identical to a stranger
-- with no grant at all (see the throwaway fixture this migration's PR
-- description / session notes for the exact repro).
--
-- This is what 05_files_ledger's "the file_access grant gap has recurred 3
-- times across different flows (contracts, milestones, messages)" was
-- actually hitting, at the root: every caller of grantFileAccessToOrganization
-- (src/server/files/grant-access.ts) has been inserting a row that this
-- policy could never have honored, regardless of how correct the call site
-- was. Fixing the callers again (there is nothing wrong with them) would not
-- have fixed anything; this is the actual defect.
--
-- Fix: qualify the outer reference explicitly with the table name (`files`
-- is always in scope as its own default correlation name inside a policy
-- defined on it, with or without an explicit alias in CREATE POLICY),
-- removing the ambiguity instead of just reordering it.
alter policy files_read on files using (
  fn_is_team()
  or uploaded_by = auth.uid()
  or exists (select 1 from file_access fa where fa.file_id = files.id
             and (fa.grantee_user_id = auth.uid() or fn_is_org_member(fa.grantee_organization_id)))
);
