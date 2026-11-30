# 03 — API Contracts

Expands Master Spec §7. Every row below follows the same contract shape:
**Method + Path → Auth → Authz → Validation → Business rules → Side effects → Response → Errors.**
Idempotency/concurrency notes are called out explicitly wherever a mutation is financially or authorization-sensitive (per `00_SYSTEM_INVARIANTS.md`).

## 1. Auth & account

| Endpoint | Auth | Authz | Validation | Business rules | Side effects | Errors |
|---|---|---|---|---|---|---|
| `POST /api/auth/register` | none | any visitor | email format, password policy; `legalAcceptances[]` (exact versions ticked) — REQUIRED for every account-level document that is currently PUBLISHED, not required while a document is an unpublished placeholder | creates `auth.users` + `profiles`, unverified; records the ticked versions as `signup` acceptances (best-effort: the dashboard gate re-asks any that failed) | `security_events` insert, verification email queued | `400` invalid input, `409` email exists |
| `POST /api/legal/accept` | session | the caller only (user id is taken from the session, never the body) | `acceptances[]` of `{documentKey, version}`; keys limited to `terms_of_service`, `privacy_policy`; each version must be PUBLISHED | inserts append-only `legal_acceptances` (event `first_acceptance` or `reacceptance`, decided server-side); repeat = no-op | audit event `LEGAL_DOCUMENTS_ACCEPTED` | `401`; `400` invalid input; `422` a document/version could not be accepted (refresh) |
| `POST /api/auth/verify-email` | token | token owner | single-use, unexpired token | unlocks full client dashboard access | `security_events` insert | `400` invalid/expired token |
| `POST /api/auth/login` | credentials | — | rate-limited per IP+account | standard Supabase Auth flow | `security_events` insert (`login_success`/`login_failure`) | `401` invalid creds, `429` rate-limited |
| `POST /api/auth/logout` | session | self | — | server-side session invalidation, not just client token drop | `security_events` insert | `401` no session |
| `POST /api/auth/password-reset/request` | none | any visitor | rate-limited per email | single-use, time-limited token generated | email queued, `security_events` insert | `429` rate-limited (never reveals whether email exists) |
| `POST /api/auth/password-reset/confirm` | reset token | token owner | token valid+unexpired, new password meets policy | password updated, all other sessions revoked | `security_events` insert | `400` invalid/expired token |
| `POST /api/auth/reauthenticate` | session | self | current password or fresh MFA challenge | required before sensitive actions (§`04_AUTH_SECURITY_SPEC.md` §6) | short-lived "step-up" token issued | `401` failed |

## 2. Organizations & clients

| Endpoint | Auth | Authz | Validation | Business rules | Side effects | Errors |
|---|---|---|---|---|---|---|
| `POST /api/organizations` | session | new client (implicit, during registration) | org name required | creates `organizations(kind='client')` + `organization_members(org_role='org_admin')` for the registrant | audit event | `400` invalid |[^no-route-ssr]
| `GET /api/organizations/:id` | session | member of org, or founder/admin | — | — | — | `403` not a member |[^no-route-ssr]
| `POST /api/organizations/:id/members` | session | org_admin (of that org) or founder | valid email, valid `org_role` | invites a co-worker into the same client org | invite email queued, audit event | `403` not org_admin |
| `POST /api/organizations/:id/members/:memberId/role` | session | org_admin or founder | valid `org_role` | changes a member's org role. **An organization must keep at least one `org_admin`** (migration 0054; Dalolx team members are exempt) | audit event | `403`, `404`, `409` would leave the organization with no admin |

## 3. Projects & requirements

| Endpoint | Auth | Authz | Validation | Business rules | Side effects | Errors |
|---|---|---|---|---|---|---|
| `POST /api/projects` | verified client session | org member | required fields per `project_requirements` | creates `projects(status='submitted')`; rejects if account unverified (Invariant-adjacent gate) | `project_status_history` insert, Important notification to team | `403` unverified, `429` rate-limited |
| `GET /api/projects/:id` | session | org member, assigned team member, founder, or owner | — | `statusHistory`: **team** gets `from_status, to_status, reason, created_at` (the raw table is team-only since 0060); **a client gets only `to_status` and `created_at`** from `fn_project_timeline` (no reason, no actor) | — | `403` cross-tenant access blocked (Invariant 3) |
| *(page data, not an endpoint)* client project page "Timeline" | session | member of the project's organization (`fn_project_timeline(actor, project)`, service role; actor = the signed-in user) | — | anonymous events: friendly label, date, "Dalolx team", plus milestone-delivered facts. Never `actor_id`, never the internal `reason` (owner decision 8). The team page shows actor names and reasons | — | `42501` non-member → page error / 404 |
| *(page data, not an endpoint)* client project page "Your project team" | session | member of the project's organization only (`fn_project_team(actor, project)`) | — | the people ASSIGNED to the project: display name, role label, public job title (only if their team-page row is public). Never email, phone, ids or permissions; suspended/deleted people and unassigned team members never appear; empty → "We're assigning your team" | — | `42501` |
| `POST /api/projects/:id/consultation` | team session | founder/PM | — | `submitted/under_review → consultation` via `fn_transition_project_status` | notification to client | `409` invalid prior state |
| `POST /api/projects/:id/assign` | team session | founder | valid `user_id`, valid `role_on_project` | inserts `project_members` | audit event, notification to assignee | `403` |
| `POST /api/projects/:id/hold` | team session | `manage_projects` | `waitingOn` ∈ client/team/payment/external_dependency; optional `reason` ≤ 500 | `fn_hold_project`: transition to `on_hold` through `fn_transition_project_status` (state machine not bypassed) and record `waiting_on`; starts the reminder ladder (day 2/5/10, `system_settings.on_hold_reminder_days`) | audit `PROJECT_PUT_ON_HOLD`; immediate `project.on_hold` notice to the client organisation | `401`/`403`; `422` not holdable from this status; `404` |
| `POST /api/projects/:id/resume` | team session | `manage_projects` | optional `reason` | `fn_resume_project`: back to `resume_state`, `waiting_on` cleared. The platform NEVER resumes or cancels a hold by itself | audit `PROJECT_RESUMED_FROM_HOLD` | `401`/`403`; `422` not on hold; `404` |
| `POST /api/change-requests` | session | project member (client or team) | description required | creates `change_requests(status='pending')` | notification to founders | `403` |
| `POST /api/change-requests/:id/decide` | team session | founder | valid decision | approve: adjusts linked quote/milestone; reject: no financial impact | audit event (`CHANGE_REQUEST_APPROVED`/`_REJECTED`), notification to client+assignee | `409` already decided |

## 4. Quotes & contracts

| Endpoint | Auth | Authz | Validation | Business rules | Side effects | Errors |
|---|---|---|---|---|---|---|
| `POST /api/quotes` | team session | founder/PM | project in `under_review`/`consultation` | creates `quotes(status='draft')` with its `quote_items`, and (optionally) replaces the project's `milestones`[^milestones] | — | `409` invalid project state |
| `PATCH /api/quotes/:id/items` | team session | founder/PM | — | only while `status='draft'` | — | `409` if not draft |[^no-quote-items-route]
| `POST /api/quotes/:id/send` | team session | founder/PM | `quote_items` sum matches intended total; deposit % present (defaults from `system_settings`) | freezes a `quote_versions` row (Invariant 9), project → `quote_sent` | notification to client, audit event | `409` invalid state |
| `POST /api/quotes/:id/respond` | client session | org member | decision required | client `accept` → `quote_versions.accepted_at/accepted_by` set (immutable from here), project → `approved`; **`sum(milestones.amount) + deposit_amount` must reconcile against the version's total or acceptance is refused (§8 §3)**; `reject` → `quotes.status='rejected'` | notification to team, audit event | `409` already responded — **idempotent no-op**, not an error, if identical repeat; `409` unreconciled milestones |
| `POST /api/contracts/:id/generate` | team session | founder | — | creates `contract_versions(state='generated')` with computed `document_hash` | — | — |
| `POST /api/contracts/:id/accept` | client session | org member | must reference exact `version_number` + `document_hash` client is viewing | `contract_versions.state → accepted`, immutable from here (Invariant 10) | audit event, unlocks deposit invoice | `409` hash mismatch (client viewed a stale version — force refetch) |

[^milestones]: `milestones` has no creation endpoint of its own (neither this doc nor the blueprint ever named one) and is project-scoped, not `quote_version`-scoped — added to Phase 4's own migration 0033 once its absence made Checkpoint E unwalkable. Re-sending `POST /api/quotes` with a `milestones` array replaces the project's current set outright (safe pre-acceptance: nothing can have progressed past `pending` yet).

## 5. Payments & invoices — the highest-scrutiny domain

| Endpoint | Auth | Authz | Validation | Business rules | Side effects | Errors |
|---|---|---|---|---|---|---|
| `POST /api/invoices` | team session | founder/PM (usually system-generated on quote acceptance) | — | linked to project + optional milestone | notification to client | — |[^no-invoices-route]
| `POST /api/payments` | client session | org member | amount/method/currency required | creates `payments(status='submitted')` | notification to team (Important) | `403` |
| `POST /api/payments/:id/proof` | client session | org member, payment owner | screenshot file, transaction reference, amount claimed, method, datetime all required | creates `payment_proofs` | — | `400` missing fields |[^no-proof-route]
| `POST /api/payments/:id/verify` | team session | `payments.verify` permission | payment in `submitted` state | **only** path to `verified` — calls `fn_verify_payment` (Invariant 4); may transition project `deposit_pending → in_progress` (Invariant 5); recomputes the status of every invoice this payment is allocated against (migration 0033) | `audit_logs` insert (`ADMIN_APPROVED_PAYMENT`, action name only — Invariant 11), notification to client (Important) | `409` already verified/rejected — **idempotency guard, safe no-op on retry**, `403` unauthorized |
| `POST /api/payments/:id/reject` | team session | `payments.verify` | reason required | `status → rejected` | Critical notification to client | `409` already decided |
| `POST /api/payment-allocations` | team session (usually automatic) | founder/admin | `amount_allocated` cannot exceed remaining unallocated balance of the payment | links a verified payment to an invoice/milestone | — | `422` over-allocation |
| `POST /api/refunds` | team session | founder/owner only (`approved_by` required, Invariant 14) | amount ≤ original payment | creates `refunds`; **never** automatic | audit event (`critical` class), notification to client | `403` non-founder |

[^no-invoices-route]: This route was never built and, on inspection, shouldn't be — every real invoice in the system is system-generated: the deposit invoice at quote acceptance, and each milestone's invoice unlocked automatically (deposit verification for milestone 1, the prior milestone's approval for every milestone after — migration 0033). A standalone creation endpoint has no legitimate caller.
[^no-proof-route]: Also never built, also intentional: `POST /api/payments` creates the payment and its `payment_proofs` row together in one call (`src/validation/payments.ts`'s own comment: "a submitted payment is meaningless without its evidence"). Same reasoning Phase 3 applied to `PATCH /api/quotes/:id/items`.

## 6. Milestones

| Endpoint | Auth | Authz | Validation | Business rules | Side effects | Errors |
|---|---|---|---|---|---|---|
| `POST /api/milestones/:id/deliver` | team session | assigned member or founder | deliverable files attached | sets `delivered_at`, `first_review_deadline`; project → `milestone_review` | Important notification to client, reminder job scheduled | `409` already delivered — allowed as re-delivery, logged distinctly |
| `POST /api/milestones/:id/approve` | client session | org member | milestone in `milestone_review` | `client_response='approved'`; unlocks next milestone's invoice if one exists (migration 0033 — milestone 1's own invoice instead unlocks at deposit verification, see §5); project → `milestone_approved`, then `completed` automatically if this was the last milestone **and every invoice is already paid** | audit event, notification to team | `409` idempotent no-op if already approved |
| `POST /api/milestones/:id/request-revision` | client session | org member | description required | creates `revision_requests`; project → `revision_requested` | notification to assigned engineer | `403` |
| `POST /api/milestones/:id/dispute` | client session | org member | reason required | creates `disputes`; project → `disputed`, `resume_state` preserved | Critical notification to founders | `403` |

## 7. Disputes

| Endpoint | Auth | Authz | Validation | Business rules | Side effects | Errors |
|---|---|---|---|---|---|---|
| `POST /api/disputes` | session | project member (client org or team) | `projectId`, `reason` (≤500); optional `description` (≤2000), `milestoneId` | `fn_open_dispute`: only from `in_progress` / `milestone_review`; one open dispute per project; project → `disputed`, `resume_state` preserved; **never moves money** (Invariant 14) | audit event, Critical notification to founders | `400`, `401`, `403`, `409` already open / wrong state |
| `POST /api/disputes/:id/resolve` | team session | founder/owner | resolution text required | `status → resolved`; project resumes `resume_state` unless resolution changes it explicitly | audit event, notification to client; **never** auto-creates a refund (Invariant 14) | `403` |

## 8. Files

| Endpoint | Auth | Authz | Validation | Business rules | Side effects | Errors |
|---|---|---|---|---|---|---|
| `POST /api/files/upload-url` | session | project member; category `portfolio_public` additionally requires founder/owner (`fn_is_founder_or_owner`), max 5 MB, png/jpeg/webp | issues short-lived presigned R2 PUT URL (`01_SYSTEM_ARCHITECTURE.md` §5) | — | `422` policy violation (type/size) |
| `POST /api/files/:id/complete` | session | uploader | object exists in R2, checksum matches | `files` row → `active` | audit event if `category` is sensitive | `409` object not found in R2 (upload failed) · `422` content-type mismatch, or (category `portfolio_public`) first bytes are not a real JPEG/PNG/WebP of the declared type — file stays `pending` |
| `GET /api/files/:id/download-url` | session | explicit `file_access` grant | — | issues short-lived presigned GET URL | audit event for sensitive categories | `403` no grant (Invariant 8) |
| `DELETE /api/files/:id` | session | owner, founder, or admin | — | `lifecycle_state → scheduled_for_deletion` (not instant — Invariant 17) | audit event | `403` |

## 9. Messaging

| Endpoint | Auth | Authz | Validation | Business rules | Side effects | Errors |
|---|---|---|---|---|---|---|
| `POST /api/conversations/:id/messages` | session, email-verified | `conversation_members` (Invariant 7) | `client_message_id` present; `body` non-empty OR ≥1 attachment; `body` ≤8000 chars (provisional default — no founder-set limit exists yet, see Open Decisions) | insert with unique `(conversation_id, sender_id, client_message_id)` — retried sends are no-ops (Invariant 15) | Realtime broadcast to authorized members; notification event **deferred to Phase 7** (`06_MESSAGING_NOTIFICATION_SPEC.md` §9 — retrofit, not built per-domain twice) | `409` treated as success (idempotent, returns the existing row), not an error to the caller |
| `GET /api/conversations/:id/messages` | session | `conversation_members` (Invariant 7) | `limit` ≤100 | cursor pagination by `created_at`/id, descending fetch reversed to ascending for display (§3) | — | `403` not a member |
| `GET /api/conversations` | session | RLS-filtered (Invariant 7) | — | one row per conversation the caller can access, with last-message preview + unread count (`conversation_members.last_read_at`, absent = never read) | — | — |
| `POST /api/conversations/:id/read` | session | `conversation_members` (Invariant 7) | — | upserts the caller's `conversation_members.last_read_at = now()` (lazy row creation for project conversations — see `02_DATABASE_SPEC.md` §8 addendum in `0023_messaging_hardening_and_realtime.sql`) | — | `403` not a member |
| `POST /api/conversations/direct` | session, email-verified | DM eligibility (`06_MESSAGING_NOTIFICATION_SPEC.md` §11, narrowed 2026-09-10 — Client↔Developer only, 1:1, blocking-aware) | `otherUserId` present, ≠ caller | reuses an existing 1:1 thread if one exists (clearing `left_at` if the caller had left it); else creates one | security event on eligibility/block denial | `403` no established relationship or blocked; `400` self-DM |
| *(page data, not an endpoint)* "New message" picker | session | `fn_list_direct_message_targets(actor)` (service role; actor = the signed-in user, never request input) lists ONLY people the route above would accept: the team assigned to your organization's projects (if you are a client) or the client users of projects you are assigned to (if you are team). Team-to-team and client-to-client are not offered (the route refuses them). Blocked (either way), suspended and deleted people, and yourself are left out. Never a user directory | — | picker → `POST /api/conversations/direct` → opens the new or existing conversation | — | — |
| `POST /api/conversations/:id/leave` | session | existing member (direct conversations only) | — | sets caller's `conversation_members.left_at`; conversation and history retained, just hidden from the caller's default list | — | `400` not a direct conversation; `403` not a member |
| `POST /api/conversations/:id/rejoin` | session | prior member (direct conversations only) | — | clears `left_at`; full history immediately visible again | — | `403` no prior membership |
| `POST /api/conversations/:id/archive` | session, Developer/team only | `fn_is_team()` (direct conversations only) | — | sets `conversations.archived_at`/`archived_by` | security event | `403` not team; `400` not a direct conversation; `404` already archived |
| `POST /api/messages/:id/report` | session | conversation member | `reason` required | inserts into `message_reports` (status `open`); never modifies the reported message | security event | `404` message not found; `403` not in that conversation |
| `POST /api/users/:id/block` | session | self only | `id` ≠ caller | inserts into `blocked_users`; blocks DM creation and sending both directions | — | `400` self-block |
| `DELETE /api/users/:id/block` | session | self only | — | removes the block | — | — |
| `PATCH /api/messages/:id` | session | original sender only | `body` non-empty | `message_edits` history row inserted before update (edit history retained) | — | `403` not sender |
| `DELETE /api/messages/:id` | session | sender (soft) or founder/admin (hard, logged) | — | sender: `hidden_at` set (user-facing only); admin: logged deletion, underlying record retained per retention policy | audit event + security event for admin deletion | `403` |

## 10. Notifications

| Endpoint | Auth | Authz | Validation | Business rules | Side effects | Errors |
|---|---|---|---|---|---|---|
| `GET /api/notifications` | session | self | — | — | — | — |
| `POST /api/notifications/:id/read` | session | self | — | `read_at` set | — | `403` |
| `GET /api/notification-preferences` | session | self (RLS `notification_preferences_self`) | — | every explicit preference row the caller has set; **no row means enabled** | — | `401` · `500` |
| `PUT /api/notification-preferences` | session | self | `{ channel: in_app\|email, eventType ≤64, enabled: boolean }` | upsert of one (channel, event type); Critical-priority in-app delivery cannot be disabled (§`01`) | — | `400` · `401` · `500` |

## 11. Reviews & portfolio

| Endpoint | Auth | Authz | Validation | Business rules | Side effects | Errors |
|---|---|---|---|---|---|---|
| `POST /api/testimonials` | client session | member of the project's organization (`fn_submit_testimonial`); project `completed` or `closed` | `{ projectId, quote 10–600, authorName 2–80, authorTitle ≤80?, consent: boolean }` — no rating fields, no `organizationId` (taken from the project) | one row, `visibility='private'`, `original_quote` = the client's text (immutable); consent unticked is accepted as private feedback | audit `TESTIMONIAL_SUBMITTED`; Standard notification to founders/owner | `400` · `401` · `403` not a member · `404` · `409` already submitted for this project · `422` project not completed |
| `PATCH /api/testimonials/:id` | team session | founder/owner (`admin` alone is refused; denial → `security_events`) | `{ quote 10–600 }` | `quote` changes, `original_quote` never does | audit `TESTIMONIAL_EDITED` with before + after; client notified (Standard); public page revalidated; identical text → `200 unchanged`, nothing logged | `400` · `401` · `403` · `404` · `422` |
| `POST /api/testimonials/:id/publish` | team session | founder/owner | `client_consent_given=true` required (also a DB CHECK: `visibility='private' or client_consent_given`) | `visibility → public`; public page revalidated | audit `TESTIMONIAL_PUBLISHED` | `400` · `401` · `403` · `404` · `422` no consent recorded |
| `POST /api/testimonials/:id/unpublish` | team session | founder/owner | — | `visibility → private` | audit `TESTIMONIAL_UNPUBLISHED` | `400` · `401` · `403` · `404` |
| `POST /api/testimonials/:id/withdraw` | client session | member of the submitting organization (`fn_withdraw_testimonial`) | — | consent → false AND `visibility → private` in one statement; cannot be re-published until consent is given again (`/consent`); public page revalidated | audit `TESTIMONIAL_CONSENT_WITHDRAWN` (only when something changed; a second call is a harmless `200`) | `400` · `401` · `403` · `404` |
| `POST /api/testimonials/:id/consent` | client session | member of the submitting organization (`fn_regrant_testimonial_consent`) | — | consent → true; **visibility stays private**: only a founder/owner can publish it again (`/publish`), so the client can never publish by themselves. A second call is a harmless `200` (`changed:false`). The old "re-consent flow deferred" note no longer applies | audit `TESTIMONIAL_CONSENT_GIVEN`; Standard notification to founders + owner (`testimonial.reconsented`) | `400` · `401` · `403` · `404` |
| `POST /api/testimonials/:id/consent` | client session | member of the submitting organization (`fn_regrant_testimonial_consent`) | — | consent → true AGAIN after a withdrawal; **visibility stays private**: only a founder/owner can publish it (`POST /api/testimonials/:id/publish`), so the client can never publish alone. A second call is a harmless `200 {changed:false}` | audit `TESTIMONIAL_CONSENT_GIVEN` (only when something changed); Standard notification to founders/owner (`testimonial.reconsented`); the public page is NOT refreshed (nothing became public) | `400` · `401` · `403` · `404` |
| `POST /api/portfolio-projects` | team session | founder/owner (`admin` alone refused; denial → `security_events` `forbidden_portfolio_edit`); write runs through the caller's RLS-scoped client | `{ title 3–120, slug kebab-case 3–80, summary ≤300?, description ≤6000 plain text?, sourceProjectId?, visibility public\|private (default private), confirmedReal? }` | `visibility=public` requires `confirmedReal: true` (no fabricated data); source project must be `completed`; slug unique | audit `PORTFOLIO_CREATED`; `/`, `/portfolio`, `/portfolio/[slug]` revalidated | `400` · `401` · `403` · `404` source project · `409` slug taken · `422` |
| `PATCH /api/portfolio-projects/:id` | team session | founder/owner | any subset of the create fields (≥1); `confirmedReal: true` whenever `visibility` is set to public | no hard delete: unpublish = `visibility → private` | audit `PORTFOLIO_UPDATED` (+ `PORTFOLIO_VISIBILITY_CHANGED` from/to); public pages revalidated | `400` · `401` · `403` · `404` · `409` · `422` |
| `POST /api/portfolio-projects/:id/media` | team session | founder/owner | `{ fileId, altText 1–160 }` | `fn_add_portfolio_media`: file category `portfolio_public`, `active`, uploaded by a founder/owner, not already used, max 8 per case study; first image = cover | audit `PORTFOLIO_MEDIA_ADDED`; public pages revalidated | `400` · `401` · `403` · `404` · `409` (unfinished upload / reused / 9th image) · `422` (wrong category) |
| `PATCH /api/portfolio-projects/:id/media/:mediaId` | team session | founder/owner | `{ direction: up\|down }` or `{ altText 1–160 }` (never both) | image must belong to `:id` (else `404`); move swaps with neighbour, no-op at the edge | audit `PORTFOLIO_MEDIA_MOVED` / `PORTFOLIO_MEDIA_ALT_CHANGED`; revalidated | `400` · `401` · `403` · `404` |
| `POST /api/owner/services` | team session | founder/owner (denial → `security_events` `forbidden_catalogue_edit`) | `{ categoryId uuid, name 2–120, slug a-z0-9-, description ≤600, status available\|company_capability\|coming_soon }` | inserts a service under the caller's own RLS (`services_write`); audit `SERVICE_CREATED`; revalidates `/` and `/services`. 201 `{ id }` · 400 · 403 · 409 duplicate slug |
| `PATCH /api/owner/services/:id` | team session | founder/owner | any subset of the create fields (≥1) | audit `SERVICE_UPDATED`; revalidates public pages. 404 unknown id |
| `DELETE /api/owner/services/:id` | team session | founder/owner | — | audit `SERVICE_DELETED`; revalidates public pages |
| `POST /api/owner/service-categories` | team session | founder/owner | `{ name 2–120, slug, description ≤400, sortOrder? }` | audit `SERVICE_CATEGORY_CREATED`. 201 `{ id }` · 409 duplicate slug |
| `PATCH /api/owner/service-categories/:id` | team session | founder/owner | any subset of the create fields (≥1) | audit `SERVICE_CATEGORY_UPDATED` |
| `DELETE /api/owner/service-categories/:id` | team session | founder/owner | — | refused with 409 while services still belong to it; audit `SERVICE_CATEGORY_DELETED` |
| `DELETE /api/portfolio-projects/:id/media/:mediaId` | team session | founder/owner | — | `fn_remove_portfolio_media`: deletes the row AND sets its file `scheduled_for_deletion` in one transaction (reconciliation job finishes it); order renumbered | audit `PORTFOLIO_MEDIA_REMOVED`; revalidated | `401` · `403` · `404` |
| `GET /api/public-media/:id` | none (public) | served only if the media's case study is `public` | `:id` uuid | streams from the PRIVATE R2 bucket through our origin; `Content-Type` from the stored `files` row (image types only), `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=3600, stale-while-revalidate=86400`; R2 key never exposed; the only `/api/**` path exempt from the blanket `no-store` | — | one identical `404` for malformed id, unknown id, private case study, inactive file, unreadable object |

## 12. Team & administration

| Endpoint | Auth | Authz | Validation | Business rules | Side effects | Errors |
|---|---|---|---|---|---|---|
| `POST /api/team/invitations` | team session | founder/owner | valid email, valid role | founder-tier role requires `approved_by = owner` (Invariant 2); single-use expiring token | invite email queued, audit event | `403` non-founder assigning founder role without owner approval |
| `POST /api/team/invitations/:token/accept` | token | invitee | token valid+unexpired, single use | creates account + `user_roles` with the pre-selected role — invitee cannot choose role | audit event | `400` expired/used token |
| `POST /api/team/:userId/suspend` | team session | founder/owner only (Phase 13: no longer also `manage_team`, so an owner with no role row can act; `admin` alone refused; owner can never be suspended; a founder target needs the owner) | optional `{ reason ≤500 }` | `fn_check_account_action` → Auth ban (~10 y) → sessions revoked → profile flag set (`suspended_at/by/reason`) | security event `account_suspended`; audit `TEAM_MEMBER_SUSPENDED` (+ reason) | `400` own account / bad body · `401` · `403` · `404` · `409` already suspended or deleted · `500` incomplete — retry is safe |
| `POST /api/team/:userId/reinstate` | team session | same gate as suspend | — | check → Auth unban → flag cleared | security event `account_reinstated`; audit `TEAM_MEMBER_REINSTATED` | `400` · `401` · `403` · `404` · `409` not suspended or deleted · `500` incomplete — retry is safe |
| `POST /api/clients/:userId/suspend` | team session | founder/owner only (there is no client-management permission; `admin` alone refused). Target must be a client — never a team member, the owner or yourself (also enforced in `fn_check_account_action`) | optional `{ reason ≤500 }` | same steps as the team suspend. **No effect on projects, payments or files.** Login message unchanged (generic) | security event + audit `CLIENT_ACCOUNT_SUSPENDED`; refusals that look like probing are recorded as `forbidden_suspend_attempt` | `400` · `401` · `403` · `404` · `409` already suspended / deleted account · `500` |
| `POST /api/clients/:userId/reinstate` | team session | founder/owner only | — | check → unban → flag cleared; a deleted (anonymized) account can never be reinstated | audit `CLIENT_ACCOUNT_REINSTATED` | `400` · `401` · `403` · `404` · `409` not suspended / deleted · `500` |
| `POST /api/system-owners/transfer` | owner session only | current owner | explicit confirmation step | the **sole** path to changing `system_owners` (Invariant 1) | `critical`-class audit event, notification to all founders | `403` any non-owner caller |
| `GET /api/audit-logs` | team session | owner/founder (limited for admin) | filters | — | **reading audit logs itself writes an `AUDIT_LOG_ACCESSED` audit event** (Invariant 12) | `403` |[^no-route-ssr]
| `GET /api/reports/export` | team session | team only (`fn_is_team()`, explicit; Phase 13 owner decision. RLS alone would also let a client organization read its own projects) | — | CSV of projects with client name, status, model, dates | — | `401` · `403` · `500` |


### 12b. Internal tasks (Phase 13 / Phase 3)

Internal work tracking on `project_tasks`. **Clients never see tasks**: no client policy, no client page or component references the table (guard: `tests/unit/tasks/internal-only.test.ts`). Writes go only through definer functions (`fn_create_task`, `fn_update_task`, `fn_set_task_status`, `fn_delete_task`; service_role only); the team keeps SELECT only. A task's assignee must be a team member (function + trigger).

| Endpoint | Auth | Authz | Validation | Business rules | Side effects | Errors |
|---|---|---|---|---|---|---|
| `POST /api/projects/:id/tasks` | team session | `manage_projects` permission or founder/owner (denial → `security_events` `forbidden_task_management`) | `{ title 2–140 trimmed, assigneeId? uuid\|null, dueDate? YYYY-MM-DD ≥ 2020-01-01 }` | project must exist; assignee must be a team member; status starts `todo` | audit `TASK_CREATED`; `task.assigned` notification to the assignee unless they created it themselves | `400` · `401` · `403` · `404` project · `422` non-team assignee |
| `PATCH /api/tasks/:id` — `{ status }` | team session | any team member or founder/owner at the route; the database function allows only the task's **assignee** or a project manager (an unassigned task: managers only) | `{ status: todo\|in_progress\|done }` (strict) | unchanged status is a no-op | audit `TASK_UPDATED` with `status_from`/`status_to` (only when it changed) | `400` · `401` · `403` · `404` |
| `PATCH /api/tasks/:id` — `{ title?, assigneeId?, dueDate? }` | team session | `manage_projects` or founder/owner | any subset, at least one (strict — a task cannot change project); never combined with `status` | omitted fields keep their current value; `null` unassigns / clears the date | audit `TASK_UPDATED`; new assignee (not the caller, not the previous one) notified | `400` (also for a malformed body, before any role check) · `401` · `403` · `404` · `422` |
| `DELETE /api/tasks/:id` | team session | `manage_projects` or founder/owner | — | hard delete (internal tracking, not a client-agreed record) | audit `TASK_DELETED` | `401` · `403` · `404` |

UI: `/team/tasks` (board: To do / Doing / Done; Mine / All + project filter; overdue = due date before today and not done) and a Tasks card on `/team/projects/:id`. Pure rules: `src/domain/tasks/board.ts`.

## 13. Scheduled jobs (internal; Phase 11)

Cloudflare Cron Trigger `*/15 * * * *` → Worker `scheduled()` (`worker.ts`) → in-process `POST /api/cron/dispatch`. Not public: every `/api/cron/**` route requires `Authorization: Bearer $CRON_SECRET` (constant-time compare, fails closed when the secret is unset). Every job runs under a database lease (`fn_acquire_job_lease`, migration 0044): at most one live run per job type, a crashed run is reaped after its lease, and a failed job retries on the next tick. Three consecutive failures raise ONE Critical `system.job_failed` notification to founders and the owner.

| Endpoint | Auth | Authz | Behaviour | Errors |
|---|---|---|---|---|
| `POST /api/cron/dispatch` | `CRON_SECRET` bearer | — | runs every job whose interval has elapsed, one at a time, isolating failures | `401`; `500` if any job failed |
| `POST /api/cron/:job` | `CRON_SECRET` bearer | — | runs one job now under the same lease; `orphan_reconciliation` (hourly), `on_hold_reminders` (hourly) | `401`; `404` unknown job; `409` another run holds the lease; `500` failed |

Notes on existing rows changed in Phase 11: `POST /api/contracts/:id/accept` now calls `fn_accept_contract_with_legal`, which accepts the contract AND records, in the same transaction, the published payment / refund / scope-change / IP terms against the project (`legal_acceptances`, event `project_agreement`); documents still unpublished are skipped. `POST /api/quotes` applies `system_settings.default_deposit_percent` when the deposit is left blank. `POST /api/site-content` accepts `material` (legal documents only): a material version re-asks everyone who already accepted; published versions are immutable.


## 14. Launch switches (Phase 12)

`src/lib/features.ts` holds capabilities that exist in code but are OFF for launch. The server is the authority: the UI hides the control **and** the API refuses.

| Switch | Default | Effect when OFF |
|---|---|---|
| `messageReactions` | `false` | `POST /api/messages/:id/reactions` answers `404 {"error":"not found"}` **before** auth, validation or any database call (so the answer reveals nothing about the session); the picker and the reactions bar are not rendered. Existing `message_reactions` rows are kept. Covered by `tests/unit/hardening/launch-switches.test.ts`. |

## 15. Support requests (Phase 13)

One client message, one team answer, a status. No thread: a client who needs to add something opens a follow-up request (`followsRequestId`). Not related to `support_actions` (the impersonation audit table).

| Endpoint | Auth | Authz | Validation | Business rules | Side effects | Errors |
|---|---|---|---|---|---|---|
| `POST /api/support-requests` | client session | member of a client organization; with `projectId` the project must belong to the user's organization, without it the user must belong to exactly one (`fn_submit_support_request`) | `{ category: project\|payment\|account\|technical\|other, subject 3–120, body 10–2000, projectId?, followsRequestId? }`; never an organization id | status `open`; **at most 5 per user per 24 h** (`rate_limit.support_requests_per_day_per_user`, only successful submissions count); a follow-up must point at the same organization's request | audit `SUPPORT_REQUEST_SUBMITTED`; Standard notification to `manage_projects` holders + founders + owner | `400` · `401` · `403` · `404` · `422` · `429` friendly message |
| `PATCH /api/support-requests/:id` | team session | `manage_projects` OR founder/owner (no support permission exists); denial → `security_events` `forbidden_support_handling` | `{ status?, response? 1–2000, assignee? "me" \| team user id \| null }`, at least one | assignee must be an active team member; `closed` is final; `resolved` can be reopened; `resolved_at`/`responded_at` stamped by the database | audit `SUPPORT_REQUEST_UPDATED`; when the status or the reply changes the client organization gets a Standard notification (+ email per preference); assigning alone notifies nobody | `400` · `401` · `403` · `404` · `409` closed · `422` |
| `POST /api/support-requests/:id/close` | client session | member of the requesting organization (`fn_close_support_request`) | — | status → `closed`, `resolved_at` kept or stamped. **Final for everyone** (the team cannot reopen it either); the client uses a follow-up request (`followsRequestId` on `POST /api/support-requests`, same rate limit) to add more | audit `SUPPORT_REQUEST_CLOSED` | `400` · `401` · `403` · `404` · `409` already closed |
| `POST /api/support-requests/:id/close` | client session | member of the requesting organization (`fn_close_support_request`) | — | status → `closed`, final for everyone (the team cannot reopen it either). To add something later the client sends a follow-up (a new request with `followsRequestId`, offered in the UI once a request is resolved or closed; it counts toward the daily limit) | audit `SUPPORT_REQUEST_CLOSED`; no notification | `400` · `401` · `403` · `404` · `409` already closed |
| *(page data)* `/dashboard/support`, `/team/support` | session | RLS: the client organization reads its own requests; the team reads all; **no direct writes for anyone** | — | the client sees subject, message, status and the team reply — never the assignee | — | — |

[^no-route-ssr]: Intentionally has no route handler. `POST /api/organizations` is done inside registration (the organization and its first `org_admin` are created by `POST /api/auth/register`); `GET /api/organizations/:id` is served by the dashboard Server Components through the user-scoped client (RLS `organizations_read` is the gate); `GET /api/audit-logs` is served by the owner/founder audit page, which writes the `AUDIT_LOG_ACCESSED` event itself, and by `GET /api/audit-logs/export` (§16) for downloads. Listed here so the contract-drift test knows the gap is deliberate.

## 16. Routes that existed in code but were missing from this contract (reconciled in Phase 13)

Each row was written from the route's own code. "RLS only" means the route checks that a session exists and the database policies decide which rows come back; it does not add a role check of its own.

| Endpoint | Auth | Authz | Validation | Business rules | Side effects | Errors |
|---|---|---|---|---|---|---|
| `GET /api/health` | none | public | — | `{ status: "ok", timestamp }`; deliberately no Supabase/R2 call, so it tells "the Worker is up" apart from "a dependency is down" (deploy smoke check) | — | — |
| `GET /api/audit-logs/export` [^no-route-ssr] | team session | founder/owner, checked explicitly (`fn_is_founder_or_owner`) **before** anything is recorded | optional `entity_type` | CSV, newest 2000 rows | audit `AUDIT_LOG_ACCESSED` (`via: export`) written first, awaited (Invariant 12) | `401` · `403` · `500` |
| `GET /api/financial/export` | team session | team only (`fn_is_team()`, explicit; Phase 13 owner decision) | — | CSV of refund history (id, date, amount, currency, project, reason) | — | `401` · `403` · `500` |
| `GET /api/conversations/search` | session | RLS only (`messages_read`: conversation members) | query `q`, optional `conversationId`, `limit` | full-text search over `messages.body_tsv`; hidden messages excluded | — | `400` · `401` |
| `GET /api/messages/:id` | session | RLS only (conversation members) | `:id` uuid | returns `id, sender_id, body, hidden_at` (used to resolve a reply's quoted parent) | — | `400` · `401` · not visible → empty/404 |
| `GET /api/system-settings` | session | founder/owner, explicit (`fn_is_founder_or_owner`), stricter than the RLS read policy | — | lists settings the caller may see | — | `401` · `403` · `500` |
| `PATCH /api/system-settings/:key` | session | non-sensitive key: owner OR `manage_system_settings`; sensitive key: owner AND a fresh step-up | `{ value }` required | `updated_by`/`updated_at` stamped; RLS is the final backstop | — | `400` · `401` (also "reauthentication required") · `403` · `404` · `500` |
| `PATCH /api/profile` | session | self only (id from the session; RLS `profiles_self_update`) | `{ fullName?, displayName?, phone?, locale? }` | writes only the caller's own row | — | `400` · `401` · `404` · `500` |
| `PATCH /api/organizations/:id` | session | an `org_admin` of that organization, or a team member (`fn_update_organization_profile`) | `{ name?, country?, preferredCurrency? (3 letters), preferredLanguage? }` | partial update | audit `ORGANIZATION_PROFILE_UPDATED` | `400` · `401` · `403` · `404` · `422` |
| `POST /api/organizations/:id/projects` | client session, verified email | member of that organization (anything else is `404`) | `createAdditionalProjectSchema` | an existing client asks for another project under their own organization (the public intake route would create a second organization) | project + history + notification, like intake | `400` · `401` · `403` unverified · `404` |
| `POST /api/organizations/invitations/:token/accept` | session | the signed-in invitee (clients self-register first; this only adds the membership) | `:token` | `fn_accept_organization_invitation` | audit `ORGANIZATION_MEMBER_JOINED` | `400` · `401` · `404` · `409` already accepted · `410` expired |
| `POST /api/auth/change-password` | session | self; the CURRENT password is re-verified first | `{ currentPassword, newPassword }` (12+ chars, upper, lower, digit, different from the old one) | per-account rate limit (same budget as login); all OTHER sessions are signed out | audit + Critical notice to the user | `400` · `401` wrong password · `429` · `500` |
| `POST /api/account/deletion-request` | client session | self; a team member is refused (`403`, recorded) | `{ confirm: true }` + a fresh step-up | anonymize, revoke sessions, scramble the Auth identity, then ban LAST; business records are kept; every step before the ban can be retried | audit of the request written BEFORE anything changes | `400` · `401` (also "reauthentication required") · `403` · `500` "retry" |
| `POST /api/owner/transfer` | owner session only | same handler as `POST /api/system-owners/transfer` (a legacy alias, so the two cannot drift) | same | same | same | same |
| `POST /api/site-content` | session | founder/owner (RLS `site_content_write` is the real gate; the route's 403 only gives a clearer message) | `{ key (lowercase, digits, _; ≤100), content (1–200 000), publish?: boolean, material?: boolean }` | inserts the next VERSION of that key (never edits in place); `material` applies to the legal documents only and asks everyone to accept again | — | `400` · `401` · `403` · `500` |
| `POST /api/messages/:id/reactions` | session, verified email | conversation participant (`fn_toggle_reaction`) | `{ emoji }` | toggles the reaction. **Switched OFF for launch** (`messageReactions=false`, see §14): answers `404 {"error":"not found"}` before auth, validation or any database call | — | `404` while off · then `400` · `401` · `403` · `404` |

[^no-quote-items-route]: Never built, intentionally (Phase 3): quote line items are written together with their `quote_versions` row by the quote-authoring flow, so a separate draft-only item endpoint would be a second way to change the same data. Do not add one.

