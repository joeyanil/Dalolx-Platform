# 06 — Messaging & Notification Specification

Expands Master Spec §9/§12. This is a core product feature (the founders specifically want a Telegram-quality experience), not a bolt-on comments box.

## 1. The one rule everything else follows

**Postgres (`messages`) is the sole system of record. Supabase Realtime is delivery transport only.** A message exists because it was persisted to Postgres inside an authorized request — never merely because a realtime/WebSocket event was observed by a client. This distinction (Invariant 15/16) exists specifically so a coding agent never builds a system where "the message happened" is inferred from a transient event stream.

```
Client composes message (client-generated client_message_id for idempotency)
  → POST /api/conversations/:id/messages (authenticated, conversation_members-checked)
  → Server persists to `messages` (unique on conversation_id+sender_id+client_message_id — Invariant 15)
  → Server broadcasts on a private, authorized Supabase Realtime channel scoped to the conversation
  → All currently-subscribed authorized clients receive the event and render it
  → Any client not currently connected receives it on next fetch/reconnect via a
    Postgres query (never realtime-only) — the realtime event is a convenience, not a
    prerequisite for the message existing
```

## 2. Realtime channel authorization

**[CONFIRMED — corrected in v1.1]** Channels are **private** and require the same authorization the REST endpoint would require — a client cannot subscribe to a conversation's channel without being an authorized `conversation_members` row, enforced via Supabase Realtime Authorization (RLS-backed), not merely by "the client happens to know the channel name." This directly implements Invariant 7 for the realtime path, not just the REST path.

## 3. Ordering, pagination, and reconnection

- **Ordering:** server-assigned `created_at` (with sufficient precision to break ties deterministically, e.g. a monotonic sequence column if two messages could share a timestamp) is authoritative for display order — never the order realtime events happened to arrive in. A client that reconnects re-fetches the canonical order from Postgres rather than trusting whatever order buffered events arrive in.
- **Pagination:** cursor-based (by `created_at`/id), loading older messages on scroll-up; never offset-based (offset pagination breaks under concurrent inserts).
- **Reconnect behavior:** on reconnect after a dropped realtime connection, the client re-subscribes **and** performs a gap-fill fetch for any messages created during the disconnected window (queried by `created_at > last_seen_message.created_at`) — realtime alone cannot be trusted to have delivered everything that happened while offline.
- **Duplicate prevention:** the `client_message_id` unique constraint means a retried send (e.g., after a flaky network response where the client isn't sure if the send succeeded) is safe to resend — the server returns the existing message rather than creating a second one (Invariant 15).

## 4. MVP feature set

Real-time project chat rooms (conversation per project) · authorized direct messages between users who share a project relationship · file attachments (subject to `07_FILE_STORAGE_SPEC.md`) · full message history with pagination · unread counts per conversation · message edit (with retained edit history) · soft delete (user-facing hide only — underlying record retained per retention rules).

## 5. Deferred features — approved (founder decision, 2026-09-12)

**[FOUNDER-CONFIRMED]** All six are approved for implementation: threads/replies, read receipts, typing indicators, presence, reactions, message search. Architecture for each is in §§13–18 below, reconciled against Master Spec §9/§6.7 (`message_reactions` as a nullable extension table, not a `messages` column — Master Spec §6.7 [CONFIRMED]), 00_SYSTEM_INVARIANTS.md (0, 7, 15, 16), the security hardening doc's CSP/Realtime allowances, and the existing `0023`/`0024`/`0025` migrations. Durable state (threads, reactions, search index) extends `messages`/adds narrow extension tables and reuses existing RLS predicates unchanged. Ephemeral state (typing, presence) is never written to Postgres — it rides Supabase Realtime's own Broadcast/Presence extensions on the same authorized `conversation:<id>` channel already in place, per Invariant 15/16's rule that Postgres remains the sole system of record for anything durable. No parallel channel topology, no parallel authorization model.

## 6. Retention & moderation

- User-facing "delete" sets `hidden_at` — the message disappears from that user's view but the underlying row (and any prior edit history) remains for the business record.
- Message edits insert a `message_edits` row **before** applying the update — full edit history retained, never overwritten.
- Administrative deletion (founder/admin removing content, e.g. abuse) is always logged as an audit event; it is a distinct, rarer action from a user hiding their own message.

## 7. Abuse / rate limiting

Message send rate is limited per user (configurable, `system_settings`) to prevent flooding a conversation. Attachment count/size per message follows the same policy as general file uploads (`07_FILE_STORAGE_SPEC.md`).

## 8. Mobile behavior

Conversation list shows last-message preview + unread badge; message composer is thumb-reachable (bottom-anchored); attachments use the native file picker; notification badges reflect unread counts across the PWA icon where the platform supports it (§`20 Mobile/PWA` of the Master Spec, `09_DASHBOARD_UI_SPEC.md`).

## 9. Notification event architecture

Per `01_SYSTEM_ARCHITECTURE.md` §6: business events (`notification_events`, append-only, typed) are generated by domain actions (new message, milestone submitted, payment verified/rejected, quote sent/responded, dispute opened, project status changed, mention, admin action) and are **decoupled** from delivery. Delivery fan-out (`notifications` per-user rows + email dispatch) reads `notification_preferences` at send time — adding Telegram later means adding one more delivery-fan-out branch, never touching the event-generation code that already exists across every domain.

## 10. Priority enforcement

Critical-priority notifications (payment rejection, security event, dispute opened, critical permission change, on-hold escalation) always deliver in-app regardless of the user's preference settings — preferences can add/remove the email channel, but cannot fully silence Critical in-app delivery.

## 11. DM eligibility — final (founder-confirmed, 2026-09-12)

**[FOUNDER-CONFIRMED — final, supersedes the 2026-09-10 "Client↔Developer" wording and blueprint §13 finding #8.]** A direct conversation between two users is permitted only if one is a `project_members` row on a project and the other is an `organization_members` row on that same project's organization — i.e. exactly one client-side party and one project-assigned party, sharing a specific project. Team-internal DMs (no `organization_members` party) and client-to-client DMs (no `project_members` party) both remain disallowed, not because either party's `roles` row is checked, but because neither pairing can satisfy this structural join in the first place.

**No `roles`/`user_roles` lookup is part of this rule.** Earlier phases used `fn_is_team()` (0023 default) and then a "Developer" role mapped to `fn_is_team()` (0024, flagged `[ASSUMPTION]`) to decide which party was the "team side." The founder's 2026-09-12 decision retired that framing entirely: **project assignment (`project_members`) is itself the authorization** — a client may DM any team member assigned to their project, full stop. This is deliberately role-agnostic so a new role (QA, support, a future title not yet invented) works automatically the moment someone is added to `project_members`, without ever touching this function again. Implemented in `fn_is_project_team_counterpart()` / `fn_start_direct_conversation()` (`0025_dm_eligibility_and_moderation_reconciliation.sql`). `fn_archive_conversation()` uses the same predicate, evaluated against the specific other party on that conversation, to decide who may archive it — not a global "is this person team" flag.

## 12. Rate limiting status

`system_settings.rate_limit.messages_per_minute` (seeded, default 30) exists but, like every other seeded `rate_limit.*` key (`src/app/api/auth/login/route.ts`), has no enforcing limiter yet — this is the same pre-existing, deliberately-scoped-out gap ("Blocker 7 scope — primitives only"), not something Phase 6 introduced or should fix in isolation. A real limiter is cross-cutting (login, registration, password-reset, project-submission, file-upload, messages all need it) and belongs in one pass, most naturally Phase 10 hardening.
