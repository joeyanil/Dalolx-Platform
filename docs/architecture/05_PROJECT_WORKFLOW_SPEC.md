# 05 — Project Workflow Specification

Expands Master Spec §5. All transitions execute exclusively through `fn_transition_project_status` (`02_DATABASE_SPEC.md` §13) — no direct `UPDATE projects SET status=...` path exists anywhere in the codebase.

## 1. State table

For every state: **Purpose → Entry conditions → Allowed exits → Who can trigger → Required data → DB mutations → Notifications → Audit → Payment implication → Failure/rollback**

### `SUBMITTED`
- **Entry:** client submits a project request (verified account required).
- **Exits →** `UNDER_REVIEW`, `CANCELLED` (client withdraws before any team action).
- **Triggered by:** system (on submission) for entry; team or client for exit.
- **DB:** `projects` insert, `project_requirements` insert, `project_status_history` insert.
- **Notify:** Important → team.
- **Payment:** none.

### `UNDER_REVIEW`
- **Entry from:** `SUBMITTED`.
- **Exits →** `CONSULTATION`, `QUOTE_SENT` (if scope is clear enough to skip consultation), `CANCELLED`.
- **Triggered by:** founder/PM.
- **DB:** status history row with `actor_id`.
- **Notify:** none required (internal state) unless team requests more info from client, which is a `CONSULTATION` entry.

### `CONSULTATION`
- **Entry from:** `UNDER_REVIEW`, or back-reference from `QUOTE_SENT` if the client needs another round before accepting.
- **Exits →** `QUOTE_SENT`, `CANCELLED`.
- **Triggered by:** founder/PM.
- **Notify:** Important → client (meeting/discussion requested).

### `QUOTE_SENT`
- **Entry from:** `UNDER_REVIEW` or `CONSULTATION`.
- **Entry condition:** a `quote_versions` row exists for the project's quote (Invariant 9 — frozen terms).
- **Exits →** `AWAITING_APPROVAL` (automatic on send), `CONSULTATION` (client requests changes before deciding).
- **Triggered by:** founder/PM (`POST /api/quotes/:id/send`).
- **DB:** `quote_versions` insert (immutable from here).
- **Notify:** Important → client.

### `AWAITING_APPROVAL`
- **Exits →** `APPROVED`, `CONSULTATION` (client wants changes — routes to a **new** quote version, never edits the sent one), `CANCELLED` (client declines).
- **Triggered by:** client response.
- **Notify:** none new (client is the one acting).

### `APPROVED`
- **Entry condition:** `quote_versions.accepted_at` is set.
- **Exits →** `DEPOSIT_PENDING` (automatic — a project cannot sit "approved" indefinitely without a payment expectation being created).
- **DB:** `invoices` row created for the deposit amount.
- **Notify:** Important → client (payment instructions) and team.

### `DEPOSIT_PENDING`
- **Exits →** `IN_PROGRESS` **only** via a verified payment (Invariant 5 — hard precondition checked inside `fn_transition_project_status` itself, not merely assumed because someone clicked a button); `ON_HOLD` (waiting_on='payment') if the client stalls past the reminder ladder (§3).
- **Triggered by:** system, automatically, the instant `fn_verify_payment` succeeds for the deposit invoice — never a manual "start work" click without an underlying verified payment.
- **Failure/rollback:** if a submitted payment is instead **rejected**, project remains in `DEPOSIT_PENDING`; client is notified (Critical) with the rejection reason and asked to resubmit.

### `IN_PROGRESS`
- **Exits →** `MILESTONE_REVIEW` (on delivery), `ON_HOLD` (any waiting reason), `DISPUTED`, `CANCELLED` (rare, team- or client-initiated termination mid-build — governed by the refund matrix in Master Spec §2.9).
- **DB:** `project_tasks` activity happens here; no project-level DB change beyond entry.

### `MILESTONE_REVIEW`
- **Entry condition:** `milestones.delivered_at` set for the current sequence milestone (`POST /api/milestones/:id/deliver`).
- **Exits →** `MILESTONE_APPROVED`, `REVISION_REQUESTED`, `DISPUTED`.
- **Notify:** Important → client; reminder job scheduled against `first_review_deadline`.

### `REVISION_REQUESTED`
- **Entry condition:** `revision_requests` row created, in-scope per the project agreement.
- **Exits →** `IN_PROGRESS` (team resumes work on the revision) → eventually back to `MILESTONE_REVIEW` on re-delivery.
- **Note:** out-of-scope requests never enter this state — they route to `change_requests` instead (§`03_API_CONTRACTS.md` §3), which is a separate mechanism entirely, not a project state.

### `MILESTONE_APPROVED`
- **Entry condition:** client approval action on the milestone.
- **Exits →** `IN_PROGRESS` (next milestone begins) or `COMPLETED` (if this was the final milestone).
- **DB:** may unlock the next milestone's invoice.
- **Payment implication:** the approved milestone's allocated payment becomes non-refundable per Master Spec §2.9.

### `ON_HOLD`
- **Entry from:** any active state; `resume_state` stores where to return to.
- **Required data:** `waiting_on ∈ {client, team, payment, external_dependency}`.
- **Exits →** `resume_state` (resolution) or `CANCELLED` (team decision after the escalation ladder, never automatic).
- **Reminder ladder (§`00_MASTER_PLATFORM_SPEC.md` §5.3):** configurable-period reminder → second reminder + escalation flag → manual team review. **The system never auto-cancels or auto-resumes.**

### `DISPUTED`
- **Entry from:** any active state via `POST /api/disputes` or `POST /api/milestones/:id/dispute`; `resume_state` stored.
- **Exits →** `resume_state` (if resolved without financial action) or a state reflecting the resolution (e.g., back to `IN_PROGRESS` after a scope clarification, or `CANCELLED` if resolution is termination).
- **Hard rule (Invariant 14):** entering this state never itself creates a `refunds` row.

### `COMPLETED`
- **Entry condition:** all agreed milestones `approved` **and** full payment `verified` for the project (Invariant 6 — re-validated server-side at the moment of transition, not assumed from an earlier check).
- **Exits →** `CLOSED`.
- **DB:** ownership/deliverable transfer flag set only now (per delivery model — Master Spec §2.4/§2.8).
- **Notify:** Important → client (delivery complete, review invitation queued).

### `CLOSED`
- **Entry condition:** administrative/financial recordkeeping finished (final invoice reconciled, files categorized per retention rules).
- **Terminal state** — no further transitions except **[RECOMMENDATION]** a founder-only reopen path for exceptional cases, which itself creates a new audit trail rather than silently un-terminating.

### `CANCELLED`
- **Entry from:** most active states, per the refund/cancellation matrix in Master Spec §2.9.
- **Required data:** reason, actor, financial disposition summary (what's retained vs. what happens next per the matrix).
- **Terminal state.**

## 2. Transition table (allowed edges only — anything not listed is rejected)

```
SUBMITTED        → UNDER_REVIEW, CANCELLED
UNDER_REVIEW      → CONSULTATION, QUOTE_SENT, CANCELLED
CONSULTATION      → QUOTE_SENT, CANCELLED
QUOTE_SENT        → AWAITING_APPROVAL, CONSULTATION
AWAITING_APPROVAL → APPROVED, CONSULTATION, CANCELLED
APPROVED          → DEPOSIT_PENDING
DEPOSIT_PENDING   → IN_PROGRESS (payment-gated), ON_HOLD
IN_PROGRESS       → MILESTONE_REVIEW, ON_HOLD, DISPUTED, CANCELLED
MILESTONE_REVIEW  → MILESTONE_APPROVED, REVISION_REQUESTED, DISPUTED
REVISION_REQUESTED→ IN_PROGRESS
MILESTONE_APPROVED→ IN_PROGRESS, COMPLETED
ON_HOLD           → <resume_state>, CANCELLED
DISPUTED          → <resume_state>, CANCELLED
COMPLETED         → CLOSED
CLOSED            → (terminal)
CANCELLED         → (terminal)
```
Any transition not on this list is rejected by `fn_transition_project_status` with a `409` and no state change — this table is the single source of truth for valid transitions, referenced (not re-derived) by `03_API_CONTRACTS.md`.

## 3. Scope-change control (cross-reference)

Full detail in Master Spec §2.7 and `03_API_CONTRACTS.md` §3. Key point restated here because it interacts with the state machine: a `change_requests` approval never itself moves `projects.status` — it modifies the *content* (quote/milestone amounts) that a normal state transition later acts on.

## 4. Build-and-handoff vs. build-and-manage interaction with lifecycle

- `build_and_handoff`: `COMPLETED → CLOSED` is the natural end of the relationship; optional future maintenance is a **new** project or `service_agreements` record, not a reopening of the closed one.
- `build_and_manage`: `service_agreements` continues independently of the originating project's `CLOSED` state — the project that built the system can close while the *service agreement* remains active on its own recurring cycle.
- `hybrid`/conversion: creates a new `service_agreements` row referencing the original project; the original project's historical financial data is never altered by the conversion (consistent with Invariant 9).
