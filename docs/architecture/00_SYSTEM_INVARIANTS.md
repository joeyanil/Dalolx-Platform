# Dalolx — System Invariants & Threat Model

**Status:** Authoritative — every other document (including `00_MASTER_PLATFORM_SPEC.md`) must remain consistent with this file. If any implementation choice would violate an invariant below, the invariant wins and the implementation must change.

**Purpose:** These are Dalolx's system *laws* — properties that must hold true at every point in time, regardless of which feature, endpoint, or future developer touches the code. A canonical domain model + invariant list exists specifically so a coding agent never has to infer "is this safe?" from scattered context.

---

## 1. Canonical domain model (source of truth per concept)

No concept has two authoritative homes. When a document needs to reference one of these, it references this table rather than redefining the concept.

| Concept | Canonical source |
|---|---|
| Project status | `projects.status` (§`05_PROJECT_WORKFLOW_SPEC.md`) |
| Owner authority | `system_owners` (§3.2.1 of Master Spec, `02_DATABASE_SPEC.md`) |
| Normal permissions | `roles` / `role_permissions` / `user_roles` (RBAC) + Postgres RLS |
| Organization membership | `organizations` / `organization_members` (`02_DATABASE_SPEC.md` §2) |
| Payment truth | `payments` (append-only) + `payment_allocations` (`08_PAYMENT_COMMERCIAL_SPEC.md`) |
| Quote truth | `quotes` (draft, mutable) → `quote_versions` (immutable once accepted) |
| Contract truth | `contracts` + `contract_versions`, keyed to a `document_hash` |
| File truth | `files` (metadata) + actual R2 object (physical); reconciled, never assumed in sync |
| Message truth | `messages` (Postgres) — Realtime is transport, never truth |
| Notification truth | `notification_events` (business event) → `notifications` (per-user delivery record) |
| Audit truth | `audit_logs` (immutable, privacy-minimized) |

---

## 2. Threat model

### 2.1 Assets

Client data · source code · payment evidence and financial records · contracts and legal agreements · authentication credentials/secrets · private messages · founder/owner authority itself.

### 2.2 Threat actors

Malicious or careless client · compromised client account · compromised team-member account · malicious insider (a team member acting outside authorized scope) · automated bots (spam registration, credential stuffing) · an attacker with a stolen session token · a malicious file upload · a general external application attacker (IDOR, injection, etc).

### 2.3 Security objectives

**Confidentiality** — a party sees only data it's authorized to see. **Integrity** — financial, contractual, and audit records cannot be silently altered. **Availability** — the platform (and specifically messaging/payment flows) resists reasonable abuse without falling over. **Accountability** — every sensitive action is attributable to an actor and is itself auditable.

---

## 3. System invariants

Each invariant states the law, then which layer(s) enforce it (never rely on one layer alone — see Invariant 0).

### Invariant 0 — Defense in depth
**No sensitive rule is enforced in exactly one place.** Every invariant below that has security consequences must be enforced at the database layer (RLS/constraints/triggers) **and** the server/API layer, never only in frontend UI logic. Frontend checks are a UX convenience, not a security boundary, anywhere in this system.

### Invariant 1 — Owner uniqueness
There is exactly one authoritative owner record in `system_owners` at any time (or, during a deliberate, audited transfer, a controlled transition window). No RBAC role grant, no `profiles` field, and no client-supplied value can create a second owner. *Enforced by:* `system_owners` table design + RLS denying all writes except through a dedicated, owner-authorized server function; `critical`-class audit event on any change.

### Invariant 2 — Founder equality
No founder (Adonis, third founder) can alter another founder's founder-level status or grant themselves founder-level permissions beyond what the owner has approved. *Enforced by:* `user_roles` writes for founder-tier roles require `approved_by` referencing the owner; RLS rejects self-approval.

### Invariant 3 — Tenant isolation
A client (or client-organization member) can never read or write another organization's projects, messages, invoices, files, quotes, or notifications. *Enforced by:* RLS policies scoped to `organization_members`/`project_members` on every client-facing table; no query path bypasses this for client-role sessions.

### Invariant 4 — Payment integrity
A payment cannot be marked `verified` by anyone other than an authorized team member acting through the server-side verification function; a verified payment's amount/currency cannot be edited in place — corrections create a new linked record. *Enforced by:* no direct client write path to `payments.status`; RLS denies client UPDATE on `payments`; `payments` rows are append/correct-via-new-record only once verified (DB trigger blocks UPDATE on protected columns post-verification).

### Invariant 5 — Deposit-gated development
A project cannot transition to `IN_PROGRESS` without an associated `payments` record in `verified` status covering the required deposit. *Enforced by:* the state-transition function for `DEPOSIT_PENDING → IN_PROGRESS` requires a verified-payment check as a hard precondition, not a UI gate.

### Invariant 6 — Ownership transfer gating
Final deliverable/IP ownership transfer cannot be marked complete while any required payment under the agreement remains unverified. *Enforced by:* the `COMPLETED`/delivery-transfer transition function re-validates full payment status server-side at the moment of transition, not just at an earlier check.

### Invariant 7 — Conversation authorization
Only authorized `conversation_members` can read or send messages in a conversation; access requires authenticated session + email verification + an established project/DM relationship. *Enforced by:* RLS on `messages`/`conversations`; Realtime channel subscription itself requires the same authorization check (Supabase Realtime Authorization), not just the initial page load.

### Invariant 8 — File privacy
A private file is never accessible by URL knowledge alone, and cannot become public through a frontend-only metadata change. *Enforced by:* `file_access` explicit-grant table + RLS; presigned URLs are short-lived and scoped; the `category = portfolio_public` transition is a server-side action requiring founder permission, not a client PATCH.

### Invariant 9 — Financial immutability
Once a quote is accepted or a payment verified, its financial terms are immutable. Any change is represented as a **new, linked version/record**, never an overwrite. *Enforced by:* `quote_versions`/payment-correction records are append-only; DB triggers reject UPDATE on protected financial columns after an acceptance/verification timestamp is set.

### Invariant 10 — Contract immutability
An accepted contract version is immutable and is tied to a `document_hash` of the exact content accepted. *Enforced by:* `contract_versions` append-only with hash column; acceptance event references the specific version+hash, not "the contract" generically.

### Invariant 11 — Audit immutability & minimization
Audit records cannot be edited or deleted through the application (only through an out-of-band, separately-audited administrative process, if ever). Audit records never contain credentials, session tokens, full file contents, or raw private message bodies — only identifiers, action names, and minimal necessary metadata. *Enforced by:* `audit_logs` has no application-level UPDATE/DELETE grant at all (RLS denies both entirely for every role); write path is append-only via server functions that redact sensitive payloads before insert.

### Invariant 12 — Reading audit logs is itself audited
Any access to `audit_logs` by a founder/owner generates its own audit event. *Enforced by:* the audit-log read endpoint always writes an `AUDIT_LOG_ACCESSED` event as part of the same transaction/request.

### Invariant 13 — No silent scope expansion
No paid work outside an approved scope begins without a `change_requests` record reaching an approved state first. *Enforced by:* process/policy + the fact that milestone/quote amounts are immutable per Invariant 9 — there is no schema path to "just add work" without a change record.

### Invariant 14 — No auto-refund on dispute
Opening a `disputes` record never itself triggers a refund; refunds require a separate, explicit, founder-authorized action referencing the dispute. *Enforced by:* `refunds` insert requires `approved_by` populated by a founder-tier or owner session; no automated job writes to `refunds`.

### Invariant 15 — Idempotent message delivery
A retried message send never creates a duplicate persisted message. *Enforced by:* client-generated idempotency key + a unique constraint on `(conversation_id, sender_id, client_message_id)` in `messages`.

### Invariant 16 — Deterministic message ordering
Messages within a conversation have a deterministic, gap-tolerant order for rendering, independent of realtime delivery order. *Enforced by:* server-assigned monotonic `created_at`/sequence value is authoritative for display order, never client-received-event order.

### Invariant 17 — Reconciled file lifecycle
`files.lifecycle_state` and the actual R2 object state are periodically reconciled; a mismatch (DB says deleted, object still exists, or vice versa) is detected and resolved by a scheduled job, never silently ignored. *Enforced by:* the orphan-reconciliation job in `07_FILE_STORAGE_SPEC.md`.

### Invariant 18 — Backup independence
A backup is never stored solely within the same infrastructure/account it protects. *Enforced by:* backup destination is a separate account/service boundary from the primary Supabase project and R2 bucket, per `11_AUDIT_BACKUP_RECOVERY_SPEC.md`.

### Invariant 19 — Production credential isolation
Production credentials, the production database, and the production R2 bucket are never present on a developer's machine or in the repository. *Enforced by:* secrets exist only in the production secret store, injected at deploy time, never committed, with restricted access to the store itself.

### Invariant 20 — Migration-only schema changes
The production schema changes only through version-controlled migrations, reviewed and applied through the same pipeline every time. Manual production schema edits are not a normal workflow. *Enforced by:* CI pipeline requirement + restricted direct-DB-console access for schema-altering statements.

---

## 4. How to use this document

Every companion document (`01`–`14`) must, for any rule it defines that touches one of the invariants above, reference the invariant number rather than re-deriving the reasoning. `14_CROSS_DOCUMENT_CONSISTENCY.md` verifies this referencing is actually done consistently.
