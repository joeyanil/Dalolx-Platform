-- Remediation Blocker 1 (DALOLX_RECONCILIATION_AUDIT.md §4/§6/§10.D).
--
-- ROOT CAUSE: a Postgres RLS `UPDATE` policy's USING/WITH CHECK clauses gate
-- *which rows* a role may touch, never *which columns*. Every affected table
-- below had a broad `for update using (fn_is_team()) with check (fn_is_team())`
-- (or equivalent) policy plus an implicit table-wide UPDATE grant to
-- `authenticated`, which together let any team-role session write directly to
-- a column that was only ever supposed to be reachable through a specific
-- SECURITY DEFINER function. This was reproduced directly against a real,
-- non-superuser role in the reconciliation audit and again in this session
-- before applying this fix (see the remediation report for both runs).
--
-- FIX MECHANISM, chosen deliberately over a session-local flag because a
-- session-local `set_config` marker is unsafe under Supabase's pooled
-- connections (a flag set on one logical request could leak into the next
-- request sharing the same physical connection): revoke the table-wide
-- UPDATE grant entirely, then re-grant UPDATE on only the columns that are
-- genuinely safe for direct writes. A SECURITY DEFINER function is
-- unaffected by this — it executes with its OWNER's privileges, not the
-- caller's, so every legitimate function-based path keeps working. This was
-- verified empirically before writing this migration: a column-only REVOKE
-- while the table-wide grant still existed did NOT block the bypass (Postgres
-- privileges are additive — a broader grant is not overridden by a narrower
-- revoke at a different level); only revoking the table-wide grant and then
-- re-granting column-level access closes it.
--
-- SCOPE DECISION, stated explicitly rather than silently chosen: for every
-- table below except `projects`, no column is re-granted at all (full
-- UPDATE lockdown from `authenticated`) rather than guessing which fields a
-- not-yet-built route will need — this task's own scope rule is "do not
-- invent additional product behavior." `projects.title`/`description` are
-- the one case where a legitimate, obviously-safe direct-edit need already
-- exists independent of any future route. As each table's real write route
-- is designed in a later phase, its safe-column allowlist should be decided
-- deliberately alongside that design, not guessed here. [RECOMMENDATION]

-- ============================================================================
-- projects.status — Invariants 5, 6
-- ============================================================================
revoke update on projects from authenticated;
grant update (title, description) on projects to authenticated;

-- ============================================================================
-- payments.status / verified_at / verified_by — Invariant 4
-- ============================================================================
-- Additionally locking `rejected_reason`, found during this remediation: it
-- has the identical exposure and no function currently governs it either
-- (no fn_reject_payment exists yet — noted as a Phase 4 prerequisite in the
-- remediation report, not created here, since writing new product functions
-- is outside this task's scope).
revoke update on payments from authenticated;
-- No safe columns re-granted — every write to `payments` after submission
-- should go through a function; none of the current columns are safe for a
-- direct team edit given today's design.

-- ============================================================================
-- quote_versions.accepted_at / rejected_at — Invariant 9
-- ============================================================================
revoke update on quote_versions from authenticated;

-- ============================================================================
-- contract_versions.state / accepted_at / accepted_by — Invariant 10
-- ============================================================================
revoke update on contract_versions from authenticated;

-- ============================================================================
-- The same pattern, closely related, found while auditing this table by
-- table rather than assuming the parent "container" tables (quotes/contracts)
-- were out of scope just because they weren't in the originally-named list:
-- quotes.status and contracts.status track the identical draft/sent/accepted
-- lifecycle as their _versions children and were left equally unprotected.
-- ============================================================================
revoke update on quotes from authenticated;
revoke update on contracts from authenticated;

-- ============================================================================
-- milestones.status — Invariants 5/6-adjacent (delivery/approval gating)
-- ============================================================================
revoke update on milestones from authenticated;

-- ============================================================================
-- invoices.status
-- ============================================================================
revoke update on invoices from authenticated;

-- ============================================================================
-- disputes.status — Invariant 14 (no path here may ever touch refunds)
-- ============================================================================
revoke update on disputes from authenticated;

-- ============================================================================
-- change_requests.status — Invariant 13
-- ============================================================================
revoke update on change_requests from authenticated;

-- Same lockdown applied to the `anon` role for completeness — `anon` should
-- never have had table-wide UPDATE on any of these in the first place (they
-- all require an authenticated session per their RLS policies), but revoking
-- explicitly here removes any doubt rather than relying on RLS alone to be
-- the only thing stopping an unauthenticated write.
revoke update on projects, payments, quote_versions, contract_versions,
  quotes, contracts, milestones, invoices, disputes, change_requests
  from anon;
