# 07 — File Storage Specification

Expands Master Spec §10. Cloudflare R2 is the sole object-storage system (never Supabase Storage — Master Spec §21 clarification). Governed by Invariants 8 and 17.

## 1. Upload architecture — direct-to-R2, presigned

**[CONFIRMED — corrected in v1.1]** Files never flow through the Worker as a proxy. Full flow:

```
1. Client requests an upload: POST /api/files/upload-url
   { project_id, category, filename, content_type, size_bytes }
2. Worker validates: authenticated + email-verified session, project membership,
   category allowed for this actor, size within policy, content_type in the allowlist
3. Worker generates a short-lived PRESIGNED PUT URL scoped to a specific R2 object key
   (expiry: minutes, not days — presigned expirations can range from 1 second to 7 days;
   uploads use the short end of that range)
4. Browser uploads the file bytes directly to R2 using the presigned PUT URL
5. Browser calls POST /api/files/:id/complete with the resulting object key
6. Worker verifies the object actually exists in R2 and its size/content-type match what
   was declared — never trusts the client's claim alone
7. `files` row inserted, lifecycle_state = 'active'
```

**Why:** keeps large ZIP/RAR/source archives off the Worker's request path — Workers on lower tiers have a request-body size ceiling well below what a real project archive can reach, and routing large files through the Worker anyway would be both slower and needlessly exposes the Worker to a DoS vector.

## 2. Download architecture

`GET /api/files/:id/download-url` checks the full authorization chain (authenticated → project/organization membership → explicit `file_access` grant → category rules) **before** issuing a short-lived presigned GET URL. No file is ever served through a permanent, guessable, or public URL except the one category that is intentionally public (`portfolio_public`).

## 3. File categories & retention posture (restated with lifecycle detail)

| Category | Retention posture | Typical trigger for cleanup |
|---|---|---|
| `temporary_working` | Short-lived by design | Once the receiving party has downloaded/used it, or on project completion |
| `payment_evidence` | Longer retention — financial record | Governed by financial retention class, not project completion |
| `contract_legal` | Retained per legal/contractual policy | Rarely deleted; superseded versions retained alongside current |
| `final_deliverable` | Depends on delivery model | `build_and_handoff`: shorter post-handoff retention window is acceptable once client has their copy; `build_and_manage`: retained as long as the service agreement is active |
| `portfolio_public` | Retained intentionally | Public content — deletion only on explicit founder action |
| `internal_operational` | Internal retention rules, never client-visible | Per `system_settings` operational retention default |

## 4. Allowed types, limits, validation

- Allowlist: PDF, PNG, JPG/JPEG, WEBP, ZIP, RAR, 7Z (where feasible), MD, TXT, CSV, JSON, common source-code extensions, common office/document formats.
- Executables and other dangerous types are rejected outright at the `upload-url` validation step — never merely warned about.
- Validation is layered: extension **and** declared `content_type` **and**, on `complete`, a check that the actually-uploaded object is consistent with what was declared. An extension alone is never trusted.
- Limits (max file size, per-project storage cap, per-user upload rate) are `system_settings`-configurable, not hard-coded.
- Objects are stored under access-controlled, non-guessable keys — never predictable paths like `/uploads/{project_id}/{filename}`.

## 5. Malware/content defense

**[RECOMMENDATION — MVP is structural, not a scanning pipeline]** No direct execution path exists for any uploaded object (private storage, never served from an application execution path); strict content-type/extension validation; private-by-default access. **[ROADMAP]** Full content/malware scanning as usage grows.

## 6. Deletion lifecycle & reconciliation — **[expanded in v1.1]**

```
active → scheduled_for_deletion → deleted
```

- Manual deletion (`DELETE /api/files/:id`) sets `scheduled_for_deletion` immediately; the underlying R2 object is removed via an R2 lifecycle rule, which is **not instantaneous** (expirations typically resolve within roughly a day of the configured point, not the instant the API call returns). The application must never assume the object is already gone the moment the API responds.
- **Orphan reconciliation job** (`fn_reconcile_file_lifecycle`, scheduled per `01_SYSTEM_ARCHITECTURE.md` §7): periodically compares `files.lifecycle_state` against actual R2 object existence and resolves drift in both directions —
  - DB says `deleted` but the object still exists → re-trigger deletion, alert if it recurs (possible lifecycle-rule misconfiguration).
  - Object physically gone but DB still says `active`/`scheduled_for_deletion` → mark `deleted`, log for investigation (should not happen under normal operation; indicates an out-of-band deletion or an error).
- This job's existence directly satisfies Invariant 17 — the system never silently assumes DB and object storage stay in sync without checking.

## 7. Backup relationship

Per Master Spec §22 and `11_AUDIT_BACKUP_RECOVERY_SPEC.md`: R2 objects are backed up **separately** from the Postgres database — a database export never includes file bytes, and this document's reconciliation job is a data-integrity check, not a backup mechanism in itself.
