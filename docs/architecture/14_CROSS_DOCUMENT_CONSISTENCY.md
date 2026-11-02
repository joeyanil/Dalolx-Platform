# 14 — Cross-Document Consistency Map

Purpose: confirm every shared entity, rule, permission, status, and workflow is defined **once**, canonically, and every other document references rather than redefines it. This is the audit trail for the whole package's internal consistency.

## 1. Canonical source per concept (restated from `00_SYSTEM_INVARIANTS.md` §1, verified against every doc)

| Concept | Canonical source | Referenced consistently in |
|---|---|---|
| Business rules (what Dalolx is/does) | `00_MASTER_PLATFORM_SPEC.md` | All companion docs reference, none restate business policy independently |
| System laws | `00_SYSTEM_INVARIANTS.md` | `01`–`13` each cite invariant numbers rather than re-deriving reasoning |
| Owner authority | `system_owners` table (`02_DATABASE_SPEC.md` §1) | Master Spec §3.2.1, `04` §3, `03` §12, `12` §2.4 |
| RBAC/permissions | `roles`/`permissions`/`role_permissions`/`user_roles` (`02` §1) | Master Spec §3.3, `03`, `04` §4 |
| Organization/tenant boundary | `organizations`/`organization_members` (`02` §2) | Master Spec §6.2 (updated), `03` §2, `05`, `12` §2.6 |
| Project status | `projects.status` enum + `fn_transition_project_status` (`02` §5, §13) | Master Spec §5, `05` (full expansion), `03` §3 — no document defines a competing status list |
| Payment truth | `payments` + `payment_allocations` (`02` §6.3) | Master Spec §11, `08` (full expansion), `03` §5, `12` §2.1 |
| Quote truth | `quotes` (draft) → `quote_versions` (immutable) (`02` §6.1) | Master Spec §2.6, `08` §10, `03` §4, `12` §2.2 |
| Contract truth | `contracts` → `contract_versions` + `document_hash` (`02` §6.2) | Master Spec §2.9/§15, `08` §10, `03` §4 |
| File truth | `files` metadata + actual R2 object, reconciled (`02` §9) | Master Spec §10, `07` (full expansion), `03` §8, `12` §2.7 |
| Message truth | `messages` (Postgres); Realtime = transport only (`02` §8) | Master Spec §9, `06` (full expansion), `03` §9, `12` §2.8 |
| Notification truth | `notification_events` → `notifications` (`02` §10) | Master Spec §12, `06` §9–10, `01` §6 |
| Audit truth | `audit_logs`, append-only, minimized (`02` §11) | Master Spec §16, `11` (full expansion), `00_SYSTEM_INVARIANTS.md` #11/#12 |

## 2. Verified corrections carried through consistently

Each correction from the critique round was checked against **every** document that touched the concept, not just the one it was first raised in:

- **Owner model (Invariant 1):** `is_owner`/email dual-source removed from Master Spec §3.2/§6.1, `02_DATABASE_SPEC.md` §1, and `04_AUTH_SECURITY_SPEC.md` §3 simultaneously — no remaining document references the old model.
- **R2 presigned uploads:** Master Spec §10.3, `01_SYSTEM_ARCHITECTURE.md` §5, `07_FILE_STORAGE_SPEC.md` §1, and `03_API_CONTRACTS.md` §8 all describe the identical direct-to-R2 flow — no document still implies the Worker proxies file bytes.
- **Realtime = transport, Postgres = truth:** Master Spec §9/§21, `06_MESSAGING_NOTIFICATION_SPEC.md` §1–3, and `12_TESTING_ACCEPTANCE_SPEC.md` §2.8 are consistent; no document describes a message as "existing" purely via a realtime event.
- **Payment allocation model:** `02_DATABASE_SPEC.md` §6.3 introduces `payment_allocations`; `08_PAYMENT_COMMERCIAL_SPEC.md` §4 and `03_API_CONTRACTS.md` §5 both reference it identically — no document still implies a payment maps 1:1 to an invoice without the allocation layer.
- **Organization/tenant model:** `02_DATABASE_SPEC.md` §2–3, `03_API_CONTRACTS.md` §2, and Master Spec §6.2/§6.3 all use `organizations`/`organization_members` as the access boundary — no document still scopes access to a bare `client_profiles` user.
- **Cost posture honesty:** Master Spec §21 and `01_SYSTEM_ARCHITECTURE.md` §7 (implicit throughout, since it's an architecture doc, not a pricing claim) both avoid an unqualified "$0 forever" statement.
- **RPO/RTO reclassification:** Master Spec §22/§24 and `11_AUDIT_BACKUP_RECOVERY_SPEC.md` §7 both present RPO ≤ 24h / RTO ≤ 48h as an **adopted recommendation**, not an open pending item — consistent tagging in both places.

## 3. Tag-usage audit

A spot-check confirms the four-tag system (`[CONFIRMED]` / `[RECOMMENDATION]` / `[ROADMAP]` / `[PENDING — LEGAL/BUSINESS]`) is applied consistently — no companion document upgrades a `[RECOMMENDATION]` from the Master Spec into an unmarked `[CONFIRMED]` fact, and no companion document silently resolves a `[PENDING]` item without flagging that it did so. Genuinely new decisions introduced during the companion-doc pass (e.g., `payment_allocations`, `organizations`, `numeric(19,4)` typing, presigned-URL architecture) are marked `[new in v1.1]` or `[CONFIRMED — added in v1.1]` at their point of introduction specifically so they're traceable back to this consistency pass rather than appearing to have been in the original interview answers.

## 4. Open items still requiring a human decision (unchanged from Master Spec §24, not silently resolved here)

Exact legal wording per jurisdiction · silence-as-milestone-acceptance legal validity · exact audit-retention day/year values per class · final production domain · OAuth provider(s) beyond email/password. Nothing in the companion-doc expansion invented answers to these — they remain flagged `[PENDING]` in their respective documents.

---

**Package status:** `00_MASTER_PLATFORM_SPEC.md` (business authority) + `00_SYSTEM_INVARIANTS.md` (system laws) + `01`–`13` (implementation-level expansion) + this consistency map together form the complete Dalolx engineering specification package. A developer or coding agent can implement any single feature by reading the Master Spec section it belongs to, the relevant companion document(s) per the map in Master Spec's "Companion document map," and `00_SYSTEM_INVARIANTS.md` for the laws that apply everywhere — without needing to invent database behavior, API contracts, permissions, workflow transitions, financial rules, file rules, or UI behavior.
