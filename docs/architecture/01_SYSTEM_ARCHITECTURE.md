# 01 — System Architecture

Expands Master Spec §21. Governed by `00_SYSTEM_INVARIANTS.md` #18–20.

## 1. Component responsibilities (no ambiguity)

| Layer | Responsibility | Explicitly NOT responsible for |
|---|---|---|
| **Next.js (App Router)** | Public site rendering, dashboard UI, client-side interactivity | Never holds service-role secrets; never trusted for authorization decisions |
| **Cloudflare Workers (via OpenNext adapter)** | Executes the Next.js app at the edge: SSR, Route Handlers, API routes | This is the **locked** deployment target — see §2 |
| **Supabase** | Postgres (all relational data), Auth (identity/session), Realtime (message/notification transport only), RLS (row-level authorization) | Not the object-storage system — R2 owns that role exclusively |
| **Cloudflare R2** | All application object storage (uploads, deliverables, portfolio assets) | Not a database; not queried relationally |
| **Scheduled jobs (Cron Triggers / job runner)** | Reminders, cleanup, reconciliation, retries | Never performs financial state changes without going through the same server functions a human action would use |
| **Email provider (Resend, or Supabase SMTP as fallback)** | Transactional email delivery | Abstracted behind an internal email-event interface so the provider is swappable (§6) |

## 2. Deployment architecture — locked decision

**[CONFIRMED]** `Next.js App Router → OpenNext adapter → Cloudflare Workers` is the **sole** authoritative deployment path. This explicitly closes off Cloudflare Pages, a plain Node server, static export, or Vercel as alternatives — no implementer chooses between these later. Verify the exact current OpenNext-for-Cloudflare configuration against Cloudflare's docs at build time, since the adapter's specifics evolve; the *choice* itself does not change without an explicit, documented decision here.

**Trigger:** a merge to the repository's main branch on GitHub (Master Spec's Source control/CI choice) fires the GitHub Actions workflow, which builds and deploys straight to Cloudflare Workers (production) — the single environment per §11. There is no separate promotion step; passing CI on main *is* the release.

## 3. Public vs. authenticated boundary

- **Public surface:** marketing site, service pages, portfolio, legal-document pages, contact/request-intake form. SEO-indexable (§`10_PUBLIC_SITE_SEO_PORTFOLIO.md`).
- **Authenticated surface:** everything under the client/team/owner dashboards. Never indexed (`noindex`, excluded from sitemap — Invariant-equivalent to Master Spec §18).
- The intake form is the one place an unauthenticated-but-registering user interacts with backend logic before full auth — it creates a `client` account + unverified project request atomically, gated by rate limiting (§7).

## 4. Request lifecycle (standard mutation)

```
Client request → Worker (Next.js Route Handler)
  → Verify session (Supabase Auth)
  → Resolve authorization (RBAC + system_owners check where relevant + RLS as second layer)
  → Validate input (schema-level + business-rule)
  → Execute in a transaction
  → Write audit event (if applicable)
  → Trigger notification event (if applicable)
  → Return typed response
```

Every step is mandatory for state-changing requests; read-only requests may skip audit/notification but never skip auth/authz.

## 5. File-upload lifecycle

```
Client requests upload → Worker validates: auth, project membership, file category, size/type policy
  → Worker issues short-lived PRESIGNED PUT URL (R2) — never proxies the file itself
  → Browser uploads directly to R2
  → Browser notifies Worker of completion (object key + checksum)
  → Worker verifies the object actually exists in R2 + matches expected metadata
  → files row inserted with lifecycle_state = active
  → audit event + notification (if relevant)
```

Rationale: keeps large ZIP/RAR/source archives off the Worker's request path entirely (Workers have a request-body size ceiling on lower tiers), and matches R2's documented presigned-upload pattern. Full detail in `07_FILE_STORAGE_SPEC.md`.

## 6. Notification lifecycle

Business event generation is decoupled from delivery channel:

```
Domain action (e.g. payment verified) → emits a notification_event (typed, immutable)
  → Delivery fan-out reads user's notification_preferences
  → In-app notification row inserted (always, for Critical priority regardless of preference)
  → Email dispatched via the email abstraction (§6.1) if enabled
  → (Future) Telegram dispatched via the same abstraction — added without touching event-generation code
```

### 6.1 Email abstraction

An internal `EmailSender` interface (send(template, recipient, data)) sits between business logic and the actual provider. MVP implementation targets Resend (or Supabase SMTP as a fallback), but nothing in the domain code references the provider directly — this is what lets the provider change later without touching business logic. Required behavior: templated event types (verification, password reset, project/payment/dispute alerts), sender identity configuration, retry-on-transient-failure, and bounce/failure handling that surfaces into observability (§10), not a silent drop.

## 7. Scheduled-job architecture

**[CONFIRMED — added in v1.1]** All recurring background work goes through one job-runner abstraction, not ad hoc individual cron entries:

```
Cron trigger fires → Job Runner
  → Look up due job(s) by type (on_hold_reminder, milestone_reminder, file_cleanup,
     notification_retry, email_retry, backup_export, orphan_reconciliation,
     invitation_expiry, ...)
  → Execute idempotently (safe to run twice for the same period without duplicate side effects)
  → Record job_run result (success/failure/partial) 
  → On failure: retry per job-type policy, and if retries exhaust, raise a Critical
     internal notification + audit event — never fail silently
```

**[RECOMMENDATION]** Note Cloudflare Workers Free currently limits Cron Triggers per account — verify the current limit at implementation time and, if the number of distinct job types exceeds it, consolidate multiple logical jobs behind a single dispatcher trigger rather than requesting one trigger per job type.

## 8. Failure handling & rate limiting

- Every external call (email, R2, Supabase) wraps in explicit error handling — no unhandled promise rejections reaching the user as a raw 500 with no context.
- Rate limiting applies to: registration, login attempts, password reset requests, project-request submission (anti-spam), message sending (abuse control), file upload requests. Limits are configurable (`system_settings`), not hard-coded magic numbers scattered through code.
- User-facing errors are typed and actionable; internal errors are logged with a correlation ID (§10) without leaking internals to the client.

## 9. Caching

- Public marketing/portfolio pages: cacheable at the edge (Cloudflare cache), safe because they contain no per-user data.
- Authenticated dashboard data: never cached at the edge; standard client-side data-fetching caching (e.g., short-lived, revalidated) only.
- Static assets: long-cache with cache-busting via build hashes.

## 10. Observability

**[CONFIRMED — added in v1.1]** Audit logs (§`00_SYSTEM_INVARIANTS.md` #11) are a business/security record, not application observability, and do not substitute for it. Required:

- Structured application logs (JSON), with a request/correlation ID threaded through every log line for a given request.
- Error tracking with stack traces for unhandled exceptions.
- Uptime checks on the public site and on critical API paths (payment verification, project intake).
- Alerting on: job-runner failures, email delivery failures, R2 upload failures, Realtime connection failure spikes, elevated error rates.
- **Hard rule:** logs must never contain secrets, session tokens, full payment screenshots, or raw private message content — same minimization principle as Invariant 11, applied to observability instead of audit data.

## 11. Environment strategy

**[CONFIRMED — updated]** Single environment: Production. There is no separate staging (or local) infrastructure tier — reviewed changes deploy directly to production through the CI pipeline.

| Environment | Supabase project | R2 bucket | Secrets | Purpose |
|---|---|---|---|---|
| Production | Production Supabase project | Production bucket | Production secret store, most restricted access | The only environment — live client/financial data |

**Invariant 19 hard rule:** production credentials/secrets are never present on a developer's machine or in the repository — they exist only in the production secret store and are injected at deploy time. With no staging tier, code review and CI checks (tests, linting, migration validation) are the only gate before a change goes live.

## 12. Migration strategy

**[CONFIRMED — updated]** Schema changes are version-controlled migration files only. Flow: `migration written → code review → applied to production via the deploy pipeline`. No manual production schema editing as a normal practice (Invariant 20), and no intermediate environment to verify a migration before it reaches production — code review and the migration's own tests are the only check beforehand.
