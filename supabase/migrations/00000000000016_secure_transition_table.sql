-- Remediation Blocker 2 (DALOLX_RECONCILIATION_AUDIT.md §4/§13 finding #1).
--
-- `project_status_transitions` (introduced in migration 0012 as the state
-- machine's own data) was never given RLS, meaning any team-role session
-- could INSERT a bogus edge (e.g., ('submitted','completed')) and thereby
-- make `fn_transition_project_status` accept an otherwise-illegal transition,
-- since the function trusts this table as ground truth.
--
-- [NEEDS DECISION — explicitly not silently chosen, and explicitly not
-- resolved here]: whether `project_status_transitions` should be folded into
-- `02_DATABASE_SPEC.md` as an official, spec-documented object, or remain a
-- scaffold-only implementation detail. This task's own rule is "do not alter
-- the architecture documents" — so this migration makes the table safe
-- either way, without pre-empting that documentation decision. See the
-- remediation report's [NEEDS DECISION] section for the two options and
-- their tradeoffs; [RECOMMENDATION] leans toward documenting it officially,
-- but that recommendation is not acted on here.

alter table project_status_transitions enable row level security;
alter table project_status_transitions force row level security;

-- Non-sensitive reference data (it documents which transitions are legal, not
-- any tenant's data) — readable by any authenticated session. Not exposed to
-- `anon` since nothing currently needs an unauthenticated read, and there's
-- no reason to widen the surface beyond what's actually used.
create policy project_status_transitions_read on project_status_transitions
  for select using (auth.uid() is not null);

-- Deliberately no INSERT/UPDATE/DELETE policy for any interactive role —
-- once RLS is forced with no write policy, every role except a superuser or
-- BYPASSRLS-attributed role (i.e. never `authenticated`/`anon`) is denied by
-- default. Belt-and-suspenders with the explicit REVOKE below, matching the
-- same two-independent-layers lesson from migration 0015: RLS policy absence
-- and grant absence are two different mechanisms, and this table now has
-- both, not just one.
revoke insert, update, delete on project_status_transitions from authenticated, anon;
grant select on project_status_transitions to authenticated;
