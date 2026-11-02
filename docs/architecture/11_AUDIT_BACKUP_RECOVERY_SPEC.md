# 11 — Audit, Backup & Recovery Specification

Expands Master Spec §16/§22. Governed by Invariants 11, 12, 18.

## 1. Audit event taxonomy

Logged domains: permissions/roles, founder/owner accounts, payments, refunds, contracts, project state, disputes, security events, client account status changes, file access/deletion (sensitive categories), administrative actions, audit-log reads themselves (Invariant 12).

Event shape: `event_id, actor, action, entity_type, entity_id, timestamp, result/status, metadata (minimized), previous_value, new_value`. An event records the **action name** (`ADMIN_APPROVED_PAYMENT`), never a duplicated copy of the full underlying record (Invariant 11).

## 2. Privacy minimization — **[new in v1.1]**

Audit metadata never contains: credentials, session/auth tokens, full payment-proof screenshots, raw private message bodies, or other unnecessary sensitive payloads. Where an audit event needs to reference such content, it references the entity ID (e.g., the `payment_proofs.id`), not the content itself — anyone with legitimate access can look up the underlying record through its own authorization path; the audit log doesn't need to duplicate it.

## 3. Immutability

`audit_logs` has no application-level UPDATE or DELETE grant for **any** role, including the owner (Invariant 11) — the write path is exclusively append via server functions. If a correction is ever genuinely needed, it takes the form of a new, linked audit record, never an edit to history.

## 4. Retention classes

| Class | Applies to | Retention posture |
|---|---|---|
| `critical` | Owner/founder authority changes, security incidents | Longest retention |
| `financial` | Payments, refunds, invoices, quote/contract acceptance | Long retention — tied to financial/legal recordkeeping needs |
| `security` | Login events, permission changes, suspicious activity | Long retention |
| `operational` | Routine non-sensitive actions | Shortest retention |

**[PENDING — BUSINESS]** exact day/year values per class — the class structure is required now; the specific numbers are a configuration value (`system_settings`), not hard-coded in this document.

## 5. Backup architecture — corrected for independence

**[CONFIRMED — corrected in v1.1]** A backup stored solely inside the same account/project it protects is not a real backup (Invariant 18). Corrected architecture:

| Component | Primary | Backup destination | Independence requirement |
|---|---|---|---|
| Postgres/Supabase | Production Supabase project | Scheduled encrypted export pushed to a **separate** storage destination outside that Supabase project (e.g., a private, access-restricted location distinct from the primary account) | Must survive the primary Supabase project being paused, deleted, or compromised |
| R2 objects (critical categories only — `contract_legal`, `payment_evidence`, `final_deliverable`; **not** `temporary_working`, which is disposable by design) | Cloudflare R2 | Independent destination or replicated storage, separate from the primary bucket/account boundary | Must survive the primary R2 bucket being misconfigured or compromised |
| Git repository | GitHub | Standard GitHub protections (branch protection, no force-push to `main`) | — |
| Secrets/environment config | Cloudflare/Supabase secret stores | Documented recovery runbook — **never** a plaintext copy in a general-purpose repo, including GitHub, which is not by itself a secure vault for sensitive production values | Runbook must be independently accessible even if primary secret store is unavailable |
| Configuration documentation | — | Alongside the runbook | — |

**Explicit correction:** GitHub Actions automation is acceptable as the *mechanism* that performs scheduled exports, but the *destination* of those exports must not simply be "another folder in the same GitHub org with the same access boundary as everything else" if that org effectively shares a blast radius with the primary systems — the exports themselves must be encrypted and access-restricted, and the destination must be treated as a genuinely separate trust boundary.

## 6. Required practices

Backup verification (confirm exports are actually restorable, not merely "the export job exited 0") · written restoration procedure · retention of multiple backup versions, not just the latest · periodic recovery testing (**[RECOMMENDATION]** quarterly).

## 7. RPO/RTO — **[reclassified from "pending" in v1.1]**

**[RECOMMENDATION — adopted MVP operational target]** RPO ≤ 24h / RTO ≤ 48h, appropriate for a 3-person team's operational reality. This is a concrete target to engineer the backup schedule and runbook against now — not an open question — and should be tightened once revenue justifies dedicated backup infrastructure.

## 8. Disaster scenarios & response

| Scenario | Response |
|---|---|
| Account/credential compromise (team member) | Immediate session revocation, credential rotation, `security_events` review, audit-log review of actions taken during the compromised window |
| Accidental deletion (data or files) | Restore from the most recent independent backup consistent with RPO; `files.lifecycle_state` reconciliation job (`07_FILE_STORAGE_SPEC.md` §6) helps confirm what was actually lost vs. merely marked for deletion |
| Database corruption | Restore from independent backup; verify integrity before resuming writes |
| R2 bucket loss/corruption | Restore critical-category objects from the independent backup destination; `temporary_working` files are treated as acceptable loss by design |
| Secret/credential rotation needed (e.g., suspected leak) | Runbook-driven rotation of the affected production secret(s), coordinated to avoid a production outage during rotation |
| Emergency administrative action needed | Owner-only emergency path (Master Spec §3.3), itself fully audited (`critical` class) |

## 9. Reading audit logs is itself audited

Restating Invariant 12 here because it belongs in the operational runbook: any founder/owner reviewing `audit_logs` — including during incident response — generates its own `AUDIT_LOG_ACCESSED` record. This is a deliberate design choice, not an oversight to work around during an incident.
