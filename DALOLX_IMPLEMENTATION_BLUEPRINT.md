# Dalolx — Complete Implementation Blueprint

**Source package:** `dalolx-spec.zip` — 24 documents (`00_MASTER_PLATFORM_SPEC.md` + `00_SYSTEM_INVARIANTS.md` + `01`–`20`) + `design/references/README.md`.
**Status of this document:** derived, not authoritative. Where anything here conflicts with the spec package, the spec wins — this file is the execution plan, not a new source of truth. Tags follow the spec's own convention: **[CONFIRMED]** (spec says so explicitly), **[RECOMMENDATION]** (spec's own recommendation, or a blueprint-level engineering default with no business consequence), **[NEEDS DECISION]** (genuinely unresolved — flagged, not silently answered).

---

## 0. System understanding (recap)

Dalolx is a real 3-founder software engineering agency (Joey = owner, Adonis + a third founder = equal founders) building the platform that is simultaneously: (1) its public marketing/portfolio site, (2) the client-facing operational system (request → quote → contract → pay → track → message → receive), and (3) the internal system the founders use to run the business. A future external-developer marketplace is architected for but explicitly **[ROADMAP]** — not built.

**Non-negotiable shape of the system**, established in `00_SYSTEM_INVARIANTS.md` and referenced everywhere else:
- One authoritative **owner** (`system_owners`, not a role, not an email comparison) sits above two **equal founders**; RBAC (`roles`/`permissions`/`user_roles`) handles everything else.
- **Tenant isolation** is at the **organization** level (`organizations`/`organization_members`), not the individual client user — a client company can have several logged-in employees.
- Money, contracts, quotes, and audit records are **append/correct-only, never overwritten** once accepted/verified — corrections are new linked rows, enforced by DB triggers, not application discipline.
- **Postgres is truth** for messages; Realtime is transport. **R2 is truth** for file bytes; `files` is metadata, periodically reconciled against it. **Supabase Auth + RLS + a parallel server-side check** authorize everything — no rule lives in exactly one layer (Invariant 0).
- Deployment target is **locked**: Next.js App Router → OpenNext → Cloudflare Workers, **single environment (production only, no staging/local tier)** — this is `01_SYSTEM_ARCHITECTURE.md` §11, **[CONFIRMED — updated]**, and it overrides any generic "dev→staging→prod" assumption (see §11 and §13 below).
- No payment, refund, ownership-transfer, or owner-authority action is ever expressible as a raw client-side table write — every one of them has exactly one narrow server function it can go through, and that function is where the invariant is actually enforced.

**13_IMPLEMENTATION_PLAN.md already exists in the package** with a 12-stage (Phase 0–11) dependency-ordered plan and per-phase DoD. This blueprint does not invent a competing phase list — it **adopts that phase structure verbatim** and expands each phase to the granularity the spec's own document intentionally left out (exact files, exact DB objects, exact tests). Inventing a second phase-numbering scheme would itself violate the package's own "one canonical source per concept" principle (`14_CROSS_DOCUMENT_CONSISTENCY.md`).

---

## 1. Repository structure

```
dalolx/
├── README.md                        # points to docs/architecture as the actual source of truth
├── package.json  · tsconfig.json  · next.config.ts  · tailwind.config.ts  · postcss.config.js
├── wrangler.jsonc                   # Cloudflare Workers config
├── open-next.config.ts              # OpenNext-for-Cloudflare adapter config
├── middleware.ts                    # session refresh; route-group auth gates
├── .env.example  · .eslintrc / eslint.config.js  · .gitignore
│
├── docs/
│   ├── architecture/                 # verbatim copy of 00–14 (the spec package) — READ-ONLY by convention
│   ├── design/                       # verbatim copy of 15–20 + /design/references,/components,/design-notes
│   └── runbooks/                     # backup-restore.md, incident-response.md (from 11_...)
│
├── supabase/
│   ├── config.toml
│   ├── migrations/                   # see §6 — one file per 02_DATABASE_SPEC.md subsection, numbered
│   ├── tests/                        # pgTAP: rls/, functions/ — see §10
│   └── seed.sql                      # dev-only convenience seed; production seed is migration 0014
│
├── src/
│   ├── app/
│   │   ├── (public)/                 # marketing/portfolio/legal/contact — cacheable, indexable
│   │   ├── (auth)/                   # login/register/verify/reset/invite-accept — public, not marketing
│   │   ├── (client)/dashboard/       # authenticated client surface — noindex
│   │   ├── (team)/team/              # founders + future hires — noindex
│   │   ├── (owner)/owner/            # Joey only, absent from nav for anyone else — noindex
│   │   └── api/                      # Route Handlers — the privileged server surface (§7)
│   │
│   ├── components/
│   │   ├── foundations/  forms/  marketing/  dashboard/  messaging/    # per 20_UI_IMPLEMENTATION_GUIDE.md §3
│   │
│   ├── domain/                       # pure business logic — framework-agnostic, unit-testable, no I/O
│   │   ├── projects/state-machine.ts        # the transition table from 05 §2, as data + a pure validator
│   │   ├── payments/allocation.ts           # payment_allocations math + over-allocation guard
│   │   ├── quotes/reconciliation.ts         # sum(milestones)+deposit == quote total check
│   │   ├── milestones/  files/categories.ts  notifications/priority.ts
│   │
│   ├── server/                       # server-only — enforced via the `server-only` package, never bundled to client
│   │   ├── supabase/admin-client.ts         # service-role client — the ONLY file allowed to import it
│   │   ├── supabase/server-client.ts        # per-request client bound to the caller's session
│   │   ├── auth/session.ts  owner.ts  reauthenticate.ts    # owner.ts is the ONLY file that queries system_owners
│   │   ├── authz/permissions.ts             # permission-key checks mirroring role_permissions
│   │   ├── audit/log.ts                     # writeAuditEvent() — the ONLY insert path into audit_logs
│   │   ├── notifications/events.ts  email/sender.ts  email/resend-adapter.ts
│   │   ├── files/r2-client.ts  presign.ts
│   │   ├── jobs/runner.ts  + one file per job type (see §11)
│   │   └── rate-limit/limiter.ts
│   │
│   ├── lib/                          # generic utilities: dates, currency formatting, cn()
│   ├── validation/                   # zod schemas, one file per resource, imported by both client forms and API routes
│   ├── hooks/                        # client-side data + realtime hooks
│   ├── styles/globals.css
│   └── types/database.ts             # generated from the live schema — never hand-edited
│
├── tests/
│   ├── unit/            # mirrors src/domain
│   ├── integration/     # API route ↔ DB, one directory per resource
│   ├── rls/             # role-matrix tests per 12_TESTING_ACCEPTANCE_SPEC.md §3
│   ├── e2e/             # Playwright — full commercial chain per 08 §1
│   └── fixtures/
│
├── scripts/
│   ├── seed-dev.ts  generate-types.sh  verify-backup-restore.sh
│
└── .github/workflows/
    ├── ci.yml            # lint, typecheck, unit+integration+RLS tests, migration dry-run
    └── deploy.yml        # main merge → build → OpenNext → Cloudflare Workers (this pipeline *is* the release, §11)
```

**Per-directory responsibility / what must NOT go there:**

| Directory | Responsibility | Must NOT contain |
|---|---|---|
| `app/(public)` | Server-rendered, cacheable, SEO-indexable pages only | Any authenticated fetch, any per-user data, any privileged mutation |
| `app/(client)`, `app/(team)`, `app/(owner)` | Page composition + data-fetching orchestration for one role surface | Direct service-role Supabase calls (must go through `src/server/*`); business-rule logic (belongs in `src/domain`) |
| `app/api/**/route.ts` | Auth → authz → validate → call domain/server logic → respond, per the contract in §7 | Business logic itself (delegate to `src/domain`/`src/server`); it's the thinnest possible layer |
| `src/domain/**` | Pure functions: state transitions, allocation math, reconciliation checks | Any Supabase/Next.js/R2 import — if it needs I/O it isn't domain code |
| `src/server/**` | The only code allowed to hold service-role credentials or write audit/owner records | Anything imported by a Client Component (enforce with the `server-only` package) |
| `src/components/**` | Presentation + local interaction state | Data fetching that bypasses `src/hooks`/route loaders; direct DB calls |
| `supabase/migrations/**` | The **only** way the schema ever changes (Invariant 20) | Anything applied by hand against production |
| `docs/architecture/**` | Verbatim spec copy for in-repo reference | Edits — if the spec needs to change, that's a new spec revision, not a silent drift between repo docs and the real package |

---

## 2. Implementation phases (dependency-ordered, expanding `13_IMPLEMENTATION_PLAN.md`)

Each phase keeps the spec's own name/number. "Depends on" lists **hard** dependencies only (soft/parallel work is in §3).

### Phase 0 — Foundation
**Objective:** a trivial change can go from commit to production through the real pipeline.
**Depends on:** nothing.
**Files/components:** entire top-level config listed in §1 (`package.json` → `.github/workflows/`), `app/(public)/page.tsx` as a placeholder "hello world" route, `middleware.ts` stub.
**Database work:** none — Supabase project provisioned, connection verified, no schema yet.
**Backend/server work:** `wrangler.jsonc` + `open-next.config.ts` wired so `next build && opennextjs-cloudflare build && wrangler deploy` succeeds end-to-end; secrets (Supabase URL/anon key/service-role key, R2 credentials) placed in Cloudflare's secret store (never `.env` committed — Invariant 19).
**Frontend/UI work:** placeholder route only; no real UI.
**Security/RLS implications:** none yet — but this is where the secret-injection pattern that every later phase relies on is established and must be gotten right once.
**Tests required:** a CI smoke check that the pipeline itself runs (lint + typecheck on the placeholder repo).
**Acceptance criteria (DoD):** merge to `main` → GitHub Actions → live on Cloudflare Workers, production Supabase project + R2 bucket confirmed reachable from a Worker.
**What later phases depend on it:** everything — this is the only phase with no upstream dependency.

### Phase 1 — Database + migrations + RLS
**Objective:** the full schema in `02_DATABASE_SPEC.md` exists in production with RLS enforced and the immutability/authority triggers verified.
**Depends on:** Phase 0 (needs a Supabase project + a deploy pipeline that can apply migrations).
**Files/components:** all of `supabase/migrations/*` (§6 below), `supabase/tests/rls/*`, `supabase/tests/functions/*`, `src/types/database.ts` (generated after schema exists).
**Database work:** every table/enum/constraint/index in §6; `system_owners` bootstrap row (migration-created, never app code — Invariant 1); `fn_transition_project_status`, `fn_verify_payment`, `fn_grant_owner`, `fn_reconcile_file_lifecycle`; the four immutability triggers (`trg_lock_verified_payment`, `trg_lock_accepted_quote_version`, `trg_lock_accepted_contract_version`, `trg_audit_log_readonly`); RLS policy per table (§5/§6).
**Backend/server work:** none yet (no API surface calls it).
**Frontend/UI work:** none.
**Security/RLS implications:** this phase **is** the security foundation — every invariant with a database layer (0,1,3,4,7,8,9,10,11,15,16,17,20) gets its DB-level enforcement here or not at all.
**Tests required:** `supabase/tests/rls/*` — a query executed *as* each role (unauth, client A, client B, engineer, founder, owner) against every table asserts the exact row set (per `12_TESTING_ACCEPTANCE_SPEC.md` §3); `supabase/tests/functions/*` — direct `UPDATE` attempts against `payments`/`quote_versions`/`contract_versions`/`audit_logs` post-lock must fail.
**DoD:** the full RLS test suite passes; all four immutability triggers verified to reject illegal updates in a real (local or ephemeral) Postgres instance, not merely reviewed by eye.
**What later phases depend on it:** literally every remaining phase — no API route, no auth check, no UI page is meaningful until the schema + RLS exist.

### Phase 2 — Auth + RBAC + owner model
**Objective:** registration through login/logout/reset, `roles`/`permissions` seeded, invitations, `system_owners` bootstrap wired to `fn_grant_owner`, reauthentication step-up.
**Depends on:** Phase 1 (needs `profiles`, `system_owners`, `roles`, `user_roles`, `security_events` to exist + RLS).
**Files/components:** `app/(auth)/**`, `app/api/auth/**`, `src/server/auth/*`, `src/validation/auth.ts`.
**Database work:** none new — consumes Phase 1's tables; may add `system_settings` rows for rate-limit config if not already seeded.
**Backend/server work:** Supabase Auth wiring (email+password, optional Google OAuth per `04` §1 [RECOMMENDATION]), `POST /api/auth/*` per §7, `src/server/auth/owner.ts` as the **sole** `system_owners` query site, reauthentication step-up (`04_AUTH_SECURITY_SPEC.md` §6) guarding the actions listed there.
**Frontend/UI work:** login/register/verify/reset/invite-accept pages only — no dashboard yet.
**Security/RLS implications:** Invariant 1 (owner uniqueness), 2 (founder equality — `approved_by` required for founder-tier grants) become live and testable for the first time.
**Tests required:** acceptance §2.4 and §2.9 from `12_TESTING_ACCEPTANCE_SPEC.md` (owner/founder authority; account verification & suspension) — both must pass against real auth flows, not mocks.
**DoD:** `12` §2.4 and §2.9 pass end-to-end.
**What later phases depend on it:** every phase from 3 onward — nothing else can be meaningfully authorization-tested without this.

### Phase 3 — Core API: organizations, projects, quotes, contracts
**Objective:** the `SUBMITTED → APPROVED` path is exercisable end-to-end via real API calls.
**Depends on:** Phase 2 (every endpoint here requires a working session + RBAC).
**Files/components:** `app/api/organizations/**`, `app/api/projects/**`, `app/api/change-requests/**`, `app/api/quotes/**`, `app/api/contracts/**`, `src/domain/projects/state-machine.ts`, `src/domain/quotes/reconciliation.ts`.
**Database work:** consumes `organizations`, `organization_members`, `projects`, `project_members`, `project_requirements`, `project_status_history`, `quotes`, `quote_versions`, `quote_items`, `contracts`, `contract_versions` (already created in Phase 1) — no new tables, but this is where `fn_transition_project_status` gets its first real callers.
**Backend/server work:** the full `03_API_CONTRACTS.md` §1–4 surface; `fn_transition_project_status` becomes the **only** write path to `projects.status` (no route handler ever issues a raw `UPDATE projects SET status=`).
**Frontend/UI work:** none yet (Phase 8 builds the UI against this API) — optionally a bare intake form if the team wants to start collecting real requests before the full client dashboard exists (**[RECOMMENDATION]**, not required by the spec).
**Security/RLS implications:** Invariant 3 (tenant isolation) becomes testable for the first time — organization-scoped RLS on `projects`/`quotes`/`contracts` is exercised by real cross-org requests.
**Tests required:** `12` §2.2 (quote acceptance / Invariant 9) and §2.6 (tenant isolation / Invariant 3).
**DoD:** `12` §2.2 and §2.6 pass; a project can be created, quoted, and accepted purely via API calls, ending in `APPROVED` with a deposit `invoices` row created.
**What later phases depend on it:** Phase 4 (payments attach to invoices created here), Phase 6 (conversations attach to projects).

### Phase 4 — Commercial/payment system
**Objective:** the `APPROVED → COMPLETED` path is exercisable end-to-end.
**Depends on:** Phase 3 (payments/milestones are meaningless without a project + accepted quote + accepted contract).
**Files/components:** `app/api/invoices/**`, `app/api/payments/**`, `app/api/payment-allocations/**`, `app/api/refunds/**`, `app/api/milestones/**`, `app/api/disputes/**`, `src/domain/payments/allocation.ts`, `src/domain/milestones/*`.
**Database work:** consumes `invoices`, `invoice_line_items`, `payments`, `payment_proofs`, `payment_allocations`, `refunds`, `disputes`, `change_requests`, `milestones`, `milestone_deliverables`, `milestone_reviews`, `revision_requests`, `service_agreements`.
**Backend/server work:** `fn_verify_payment` gets its only caller (`POST /api/payments/:id/verify`); `DEPOSIT_PENDING → IN_PROGRESS` auto-transition wired to a successful verification (Invariant 5); milestone delivery/approval/revision/dispute flow (`05` §1.4); refund creation restricted to founder/owner sessions with `approved_by` non-null (Invariant 14).
**Frontend/UI work:** none yet.
**Security/RLS implications:** Invariants 4, 5, 6, 9, 14 all become live and testable — this is the highest-scrutiny phase in the whole build.
**Tests required:** `12` §2.1 (payment verification), §2.3 (milestone approval), §2.5 (disputes never auto-refund) — plus a dedicated idempotency test (double-verify is a safe no-op) and an over-allocation test (`payment_allocations` CHECK trigger rejects sum > `payments.amount`).
**DoD:** `12` §2.1/2.3/2.5 pass; a project can be walked from `APPROVED` through a verified deposit, a delivered+approved milestone, to `COMPLETED` purely via API calls.
**What later phases depend on it:** Phase 5 (payment-evidence files reference this), Phase 7 (payment/milestone events feed notifications), Phase 8 (payment queue UI).

### Phase 5 — File system
**Objective:** presigned upload/download works end-to-end with authorization and reconciliation.
**Depends on:** Phase 2 (auth) + Phase 3 (project membership check) — not on Phase 4, though payment-evidence files are its first heavy user.
**Files/components:** `app/api/files/**`, `src/server/files/r2-client.ts`, `presign.ts`, `src/server/jobs/orphan-reconciliation.ts`, `src/domain/files/categories.ts`.
**Database work:** consumes `files`, `file_access` (already created in Phase 1).
**Backend/server work:** the exact 7-step flow in `01_SYSTEM_ARCHITECTURE.md` §5 / `07_FILE_STORAGE_SPEC.md` §1 — presigned PUT issued by the Worker, bytes go browser→R2 directly, `complete` verifies object existence+checksum server-side before the `files` row goes `active`; `fn_reconcile_file_lifecycle` scheduled job.
**Frontend/UI work:** none yet (a bare upload widget may be built here for testing, full UI in Phase 8).
**Security/RLS implications:** Invariant 8 (no file reachable by URL knowledge alone) and 17 (reconciliation) become live.
**Tests required:** `12` §2.7 (file access authorization); a manual reconciliation run against an intentionally-induced drift case (delete the R2 object out-of-band, confirm the job detects and resolves it).
**DoD:** `12` §2.7 passes; reconciliation job correctly resolves an induced drift in a test run.
**What later phases depend on it:** Phase 6 (message attachments), Phase 8 (file browser UI).

### Phase 6 — Messaging/realtime
**Objective:** idempotent, ordered, authorized real-time conversations.
**Depends on:** Phase 3 (conversations attach to projects/organizations) + Phase 5 (attachments).
**Files/components:** `app/api/conversations/**`, `app/api/messages/**`, `src/components/messaging/**`, `src/hooks/useConversation.ts` (realtime subscription + gap-fill).
**Database work:** consumes `conversations`, `conversation_members`, `messages`, `message_edits`, `message_attachments`.
**Backend/server work:** unique `(conversation_id, sender_id, client_message_id)` idempotency (Invariant 15); private, authorized Supabase Realtime Broadcast channel per conversation (Invariant 7 applied to the realtime path, not just REST); reconnect gap-fill query.
**Frontend/UI work:** the Messaging Workspace (`18` §6) — the platform's signature screen; can be built here as a minimal version, polished in Phase 8.
**Security/RLS implications:** Invariant 7 (conversation authorization) and 15/16 (idempotency, deterministic ordering) become live at both the REST and Realtime layer.
**Tests required:** `12` §2.8 (messaging authorization + idempotency) — including the specific retried-send-same-`client_message_id` scenario.
**DoD:** `12` §2.8 passes; a manual reconnect test (drop the realtime connection mid-conversation, send a message from another client, reconnect) confirms gap-fill delivers it.
**What later phases depend on it:** Phase 7 (message-triggered notification events), Phase 8 (full dashboard messaging UI).

### Phase 7 — Notifications
**Objective:** every domain event so far (project, payment, milestone, dispute, message) fans out correctly to in-app + email.
**Depends on:** Phases 3–6 (it has nothing to notify about otherwise).
**Files/components:** `src/server/notifications/events.ts`, `email/sender.ts`, `email/resend-adapter.ts`, `app/api/notifications/**`, `app/api/notification-preferences/**`.
**Database work:** consumes `notification_events`, `notifications`, `notification_preferences`.
**Backend/server work:** `notification_events` insert at every domain action already implemented (retrofit into Phases 3–6's server functions, not a new parallel system); delivery fan-out reads `notification_preferences`; Critical priority always delivers in-app regardless of preference.
**Frontend/UI work:** notification bell/center can be stubbed here, finished in Phase 8.
**Security/RLS implications:** none new — notifications inherit the authorization of the entity they reference.
**Tests required:** one event from each domain (payment verified, milestone delivered, dispute opened, new message) correctly produces both an in-app row and a queued email.
**DoD:** the sample above passes for all four domains.
**What later phases depend on it:** Phase 8 (dashboard badges/counts need real data to build against).

### Phase 8 — Dashboards (client, team, owner)
**Objective:** every page in `09_DASHBOARD_UI_SPEC.md`/`18_UI_SCREEN_SPEC.md` exists with all required states.
**Depends on:** Phases 2–7 (this is where every prior phase's API surface gets a UI).
**Files/components:** `app/(client)/dashboard/**`, `app/(team)/team/**`, `app/(owner)/owner/**`, full `src/components/dashboard/**` and `src/components/messaging/**` component libraries per `20` §3.
**Database work:** none new.
**Backend/server work:** none new (data-fetching/composition only).
**Frontend/UI work:** every page from Master Spec §8.1–8.3, with loading/empty/error/permission-denied states per `09`/`18`; density modes (`16` §3.5) applied per surface; PWA shell + service worker (`09` §5).
**Security/RLS implications:** frontend-side enforcement is UX only (Invariant 0) — every gate here must already exist server-side from earlier phases; this phase must not introduce a check that only exists in the UI.
**Tests required:** UI/component tests per `12` §1 (mobile/PWA, accessibility, performance-budget checks against `09` §7); a phone-width manual/automated pass on every page.
**DoD:** every page in the spec exists with loading/empty/error states implemented and verified at phone width.
**What later phases depend on it:** nothing downstream depends on this except final hardening (Phase 10) and launch (Phase 11).

### Phase 9 — Public site
**Objective:** the marketing/portfolio/legal surface, SEO-correct.
**Depends on:** Phase 1 (portfolio/testimonials/services tables) — deliberately **not** dependent on Phase 8, so it can be built in parallel by a second contributor (see §3).
**Files/components:** `app/(public)/**`, `sitemap.ts`, `robots.ts`, `src/components/marketing/**`.
**Database work:** consumes `service_categories`, `services`, `technologies`, `portfolio_projects`, `portfolio_media`, `testimonials`, `team_members`, `site_content`.
**Backend/server work:** none privileged — public reads only, server-rendered.
**Frontend/UI work:** Landing, Services, Portfolio index + case study, About, Contact/intake, Legal pages, per `18` §1–3 and `10_PUBLIC_SITE_SEO_PORTFOLIO.md`.
**Security/RLS implications:** confirms the public/authenticated boundary (`01` §3) — no per-user data ever rendered on a cached route; `noindex`+`robots.txt` correctly exclude every authenticated route.
**Tests required:** SEO/indexability tests (`sitemap.xml` contains only public routes, `robots.txt` disallows `/dashboard`, `/team`, `/owner`); Lighthouse/Core-Web-Vitals against `09` §7 budgets.
**DoD:** SEO checks pass; performance/accessibility budgets met.
**What later phases depend on it:** nothing — this is a leaf.

### Phase 10 — Testing / security hardening pass
**Objective:** the last checkpoint before real client money and data touch the system.
**Depends on:** Phases 1–9 (needs the whole system to exist to test it as a whole).
**Files/components:** no new product code — this phase adds/completes `tests/**` coverage and produces a written findings list.
**Database work:** none new.
**Backend/server work:** none new (may produce fixes if hardening finds gaps).
**Frontend/UI work:** none new (may produce fixes).
**Security/RLS implications:** every invariant in `00_SYSTEM_INVARIANTS.md` gets one explicit, named test (§10 below); a secrets audit confirms no service-role key or Supabase secret reaches a client-shipped bundle.
**Tests required:** the **entire** `12_TESTING_ACCEPTANCE_SPEC.md` §2 Given/When/Then set; rate-limit enforcement tests (`04` §7); a targeted IDOR/injection/CSRF pass on the auth/authorization/payment paths specifically.
**DoD:** every Given/When/Then in `12` §2 passes; no service-role credential found in any client-shipped bundle (grep the built output, not just the source).
**What later phases depend on it:** Phase 11 — production launch should not proceed without this phase's DoD met.

### Phase 11 — Production deployment
**Objective:** backups verified, legal docs in place (even as placeholders), the system is genuinely operable, not merely "deployed."
**Depends on:** Phase 10.
**Files/components:** `docs/runbooks/backup-restore.md`, `scripts/verify-backup-restore.sh`, `.github/workflows/` backup-export job wiring.
**Database work:** none new.
**Backend/server work:** scheduled backup export job live (`01` §7, `11` §5) targeting an independent destination (Invariant 18); `system_settings` populated with real operational values (deposit %, reminder periods, rate limits) rather than defaults.
**Frontend/UI work:** none new.
**Security/RLS implications:** this phase is where Invariant 18 (backup independence) and 19 (credential isolation) get their final production verification.
**Tests required:** a real restoration drill into a **separate temporary project** (never overwrite production to test a restore); legal-document versioning/acceptance flow exercised end-to-end even with `[PENDING — LEGAL]` placeholder text.
**DoD:** restoration drill succeeds against the separate project; placeholder legal docs are versioned and the acceptance-recording flow works.
**What later phases depend on it:** nothing — this is the terminal phase for MVP.

---

## 3. Dependency graph

```mermaid
graph TD
    P0["Phase 0: Foundation"] --> P1["Phase 1: DB + RLS"]
    P1 --> P2["Phase 2: Auth + RBAC + Owner"]
    P2 --> P3["Phase 3: Core API<br/>(orgs/projects/quotes/contracts)"]
    P3 --> P4["Phase 4: Commercial/Payments"]
    P2 --> P5["Phase 5: Files"]
    P3 --> P5
    P3 --> P6["Phase 6: Messaging"]
    P5 --> P6
    P3 --> P7["Phase 7: Notifications"]
    P4 --> P7
    P5 --> P7
    P6 --> P7
    P2 --> P8["Phase 8: Dashboards"]
    P3 --> P8
    P4 --> P8
    P5 --> P8
    P6 --> P8
    P7 --> P8
    P1 --> P9["Phase 9: Public Site"]
    P8 --> P10["Phase 10: Hardening"]
    P9 --> P10
    P10 --> P11["Phase 11: Production Launch"]
```

**Hard dependencies** (cannot start until the upstream phase's DoD is met): 0→1→2→3→4; 2+3→5; 3+5→6; 3+4+5+6→7; 2+3+4+5+6+7→8; 8+9→10→11.

**Soft dependencies** (helpful to have, not blocking): Phase 9 benefits from Phase 8's component library (`foundations/`, `marketing/`) existing first for visual consistency, but does not require it — `marketing/` components can be built directly against `16_DESIGN_SYSTEM.md` tokens independently.

**Parallelizable work:**
- **Phase 9 (public site) can run concurrently with Phases 2–8** once Phase 1 is done — it only reads `service_categories`/`services`/`portfolio_projects`/`testimonials`/`team_members`/`site_content`, none of which depend on auth, payments, or messaging. A second contributor can own this track from the moment Phase 1 lands.
- **Design-token setup** (Tailwind config from `16_DESIGN_SYSTEM.md`, the `foundations/` component set) can start immediately after Phase 0, in parallel with Phase 1 — it has no data dependency at all.
- **Within Phase 8**, the client dashboard, team dashboard, and owner dashboard are independent enough (different route groups, different nav, no shared page state) to be split across contributors once Phases 2–7 are done.
- **RLS test-writing (Phase 1)** and **migration-writing (Phase 1)** are naturally parallel once the table shapes are agreed — tests can be written against the schema in `02_DATABASE_SPEC.md` before every migration file is finalized.

**Work that must NOT begin early:**
- No UI screen renders against a real endpoint before that endpoint's RLS (Phase 1) exists — Invariant 0 means an endpoint without DB-level enforcement is not "done enough to build UI against," even for internal demo purposes.
- No payment/refund/ownership-transfer UI or logic before Phase 1's `fn_verify_payment`/`trg_lock_verified_payment`/`refunds.approved_by NOT NULL` exist — building this against an unenforced backend risks the UI silently becoming the *only* enforcement, which is exactly the failure mode the invariants exist to prevent.
- Nothing from `23_...Roadmap` (Master Spec §23) starts at all in MVP phases: external-developer marketplace, automated recurring billing, AI-assisted features, native apps, live FX integration, full malware scanning, public SLA claims, message reactions/typing/presence/read-receipts, the support-session/impersonation *feature* (its schema, `support_actions`, is fine to create in Phase 1 since it's already in `02_DATABASE_SPEC.md` §11 — the UI/workflow around it is what's deferred), Telegram channel, optional client-facing 2FA.
- Production domain/DNS should not be hard-coded anywhere before Phase 0's config-driven-domain requirement (Master Spec §21) is actually verified — grep for hard-coded hostnames as a Phase 0 exit check.

**Work that requires database/RLS completion (Phase 1):** everything in Phases 2–9 without exception.
**Work that requires authentication (Phase 2):** Phases 3–8; Phase 9 is the one exception — the public site itself needs no auth, though its intake form touches the Phase-2 registration path.
**Work that requires storage/R2 (Phase 5):** message attachments (6), milestone deliverables and payment-proof screenshots (4/8 UI), contract documents (3), portfolio media (9).
**Work that requires deployment infrastructure (Phase 0):** the Cloudflare Workers request-body-size ceiling directly shapes Phase 5's presigned-upload design (must be decided before Phase 5, not discovered during it); Cron Trigger availability/limits shape Phase 7's job-runner consolidation strategy and Phase 11's backup scheduling.

---

## 4. Architecture → code mapping

| Subsystem | Spec source | DB objects | Server/domain code | API surface | UI surface | Tests |
|---|---|---|---|---|---|---|
| System ownership | `00_INV` #1, Master §3.2.1, `04` §3 | `system_owners`, `fn_grant_owner` | `src/server/auth/owner.ts` (sole query site) | `POST /api/system-owners/transfer` | `app/(owner)/owner/settings` | `12` §2.4; `rls/system_owners.test` |
| RBAC | Master §3.3, `02` §1, `04` §4 | `roles`,`permissions`,`role_permissions`,`user_roles` | `src/server/authz/permissions.ts` | `POST /api/team/invitations`(+`/accept`) | `app/(team)/team/team` | `12` §2.4/2.9 |
| Tenant isolation | `00_INV` #3, `02` §2, `03` §2 | `organizations`,`organization_members` | `src/server/supabase/rls-context.ts` | `POST/GET /api/organizations*` | org-scoped everywhere under `app/(client)/dashboard` | `12` §2.6; `rls/*` per table |
| Project state machine | `05` (full), `02` §5/§13 | `projects`,`project_status_history`,`fn_transition_project_status` | `src/domain/projects/state-machine.ts` | `POST /api/projects*`, `/quotes/:id/respond`, `/contracts/:id/accept`, `/payments/:id/verify` (auto-transition) | `dashboard/projects/[id]`, `team/projects/[id]` | `12` §2.2; transition-table unit tests |
| Payments | `00_INV` #4/5/6/9/14, `08` (full), `02` §6.3, `03` §5 | `payments`,`payment_proofs`,`payment_allocations`,`refunds`,`fn_verify_payment`,`trg_lock_verified_payment` | `src/domain/payments/allocation.ts` | `POST /api/payments*`, `/payment-allocations`, `/refunds` | `dashboard/payments`, `team/payments` | `12` §2.1; idempotency + over-allocation tests |
| Quotes | `00_INV` #9, `08` §10, `02` §6.1, `03` §4 | `quotes`,`quote_versions`,`quote_items`,`trg_lock_accepted_quote_version` | `src/domain/quotes/reconciliation.ts` | `POST /api/quotes*` | `team/*` (author), client project detail (respond) | `12` §2.2 |
| Contracts | `00_INV` #10, `08` §10, `02` §6.2, `03` §4 | `contracts`,`contract_versions`,`trg_lock_accepted_contract_version` | — (thin route logic) | `POST /api/contracts/:id/{generate,accept}` | `team/contracts`, client project detail | hash-mismatch rejection test |
| Milestones | Master §5.4, `05`, `02` §7, `03` §6 | `milestones`,`milestone_deliverables`,`milestone_reviews`,`revision_requests` | `src/domain/milestones/*` | `POST /api/milestones/:id/{deliver,approve,request-revision,dispute}` | `dashboard/projects/[id]/milestones` | `12` §2.3 |
| Change requests | Master §2.7, `03` §3 | `change_requests` | — | `POST /api/change-requests`(+`/decide`) | client project detail (request), team project detail (decide) | approval-adjusts-quote, no-direct-status-change test |
| Messaging | `00_INV` #7/15/16, `06` (full), `02` §8, `03` §9 | `conversations`,`conversation_members`,`messages`,`message_edits`,`message_attachments` | `src/hooks/useConversation.ts` (realtime + gap-fill) | `POST /api/conversations/:id/messages`, `PATCH/DELETE /api/messages/:id` | `dashboard/messages`, `team/messages`, `components/messaging/**` | `12` §2.8 |
| Files | `00_INV` #8/17, `07` (full), `02` §9, `03` §8 | `files`,`file_access`,`fn_reconcile_file_lifecycle` | `src/server/files/*` | `POST /api/files/upload-url`,`/:id/complete`; `GET /:id/download-url`; `DELETE /:id` | `dashboard/files`, `FileUpload` component | `12` §2.7; reconciliation drill |
| Notifications | Master §12, `06` §9–10, `01` §6 | `notification_events`,`notifications`,`notification_preferences` | `src/server/notifications/*` | `GET /api/notifications`, `POST /:id/read`, `PATCH /notification-preferences` | notification bell/center, all dashboards | one-event-per-domain fan-out test |
| Audit | `00_INV` #11/12, `11` (full), `02` §11 | `audit_logs` | `src/server/audit/log.ts` (sole insert path) | `GET /api/audit-logs` (self-auditing) | `app/(owner)/owner/audit-logs` | `rls/audit_logs.test`; `AUDIT_LOG_ACCESSED` test |
| Backups | Master §22, `11` §5–8 | (external export target, not schema) | `src/server/jobs/backup-export.ts` | — (scheduled) | — | restoration drill (Phase 11 DoD) |
| Reconciliation | `00_INV` #17, `07` §6 | `files.lifecycle_state` vs. R2 | `src/server/jobs/orphan-reconciliation.ts` | — (scheduled) | — | induced-drift test |
| Public site | Master §18/19, `10` (full), `18` §1–3 | `service_categories`,`services`,`technologies`,`portfolio_projects`,`portfolio_media`,`testimonials`,`team_members`,`site_content` | — (server-rendered reads) | none privileged | `app/(public)/**` | SEO/indexability, Lighthouse |
| Client dashboard | Master §8.1, `09` §2, `18` §4–6 | reads across most domains, org-scoped | — | consumes API above | `app/(client)/dashboard/**` | phone-width state pass |
| Founder/owner dashboard | Master §8.2/8.3, `09` §3, `18` §7–9 | reads across most domains + audit | — | consumes API above | `app/(team)/team/**`, `app/(owner)/owner/**` | phone-width pass; two-step-confirm test on payment verify |

---

## 5. Invariant enforcement map

Every invariant needs **at least two independent layers** (Invariant 0) — the "if frontend-only" column exists because it's the specific failure mode Invariant 0 is written to prevent, so it's worth naming concretely rather than treating as self-evident.

| # | Invariant (short) | DB layer | RLS layer | Server/API layer | Frontend | Files | If frontend-only enforced it |
|---|---|---|---|---|---|---|---|
| 0 | Defense in depth | — | — | code-review checklist: every sensitive route names its DB backstop | — | PR template | this invariant *is* the definition of the failure mode |
| 1 | Owner uniqueness | `system_owners` unique, no direct write grant | denies all writes except via function | `fn_grant_owner`, sole call site | owner-only controls simply absent, not disabled | `server/auth/owner.ts` | a hidden button, re-shown via devtools, would still need a real backend hole to do anything — none exists |
| 2 | Founder equality | `user_roles.approved_by NOT NULL` when role=founder | rejects self-approval | invite endpoint checks `approved_by = owner` | "pending owner approval" state shown | `server/authz/*` | an edited request payload could self-approve without the server check |
| 3 | Tenant isolation | org/project FK structure | scoped to `organization_members`/`project_members` on every table | handler derives org from session, never trusts a client-supplied ID alone | non-revealing 404 on cross-org URLs | `server/supabase/rls-context.ts`, `rls/*` | changing an ID in the URL/body would return another org's data even though no UI link ever pointed there |
| 4 | Payment integrity | `trg_lock_verified_payment` | denies client `UPDATE` on `payments` | `fn_verify_payment` sole path | verify UI is team-only, two-step confirm | `domain/payments/*` | a modified client could attempt to set its own payment "verified" directly |
| 5 | Deposit-gated development | — (function precondition) | — | transition function requires a verified payment row | no manual "start work" control exists | `domain/projects/state-machine.ts` | a team UI could offer a shortcut that starts work with no underlying payment |
| 6 | Ownership-transfer gating | — (function precondition) | — | `COMPLETED` transition re-validates payment status server-side | delivery UI only appears once `COMPLETED` is actually reached | state-machine tests | a stale cached UI state could show "download deliverables" without real payment |
| 7 | Conversation authorization | `conversation_members` FK | RLS on `messages`/`conversations` + Realtime Authorization on the channel | REST and Realtime both re-check membership | non-member sees 404 on direct URL | `hooks/useConversation.ts` | knowing an old conversation URL/ID would leak the thread if only hidden from nav |
| 8 | File privacy | non-guessable `storage_key`; `file_access` grant table | RLS on `files`/`file_access` | download-url endpoint re-checks full chain before presigning | private files never rendered as a public URL | `server/files/*` | a link merely absent from the DOM is still a real, copyable URL |
| 9 | Financial immutability | `trg_lock_accepted_quote_version` | no client `UPDATE` path post-accept | no endpoint exposes a `quote_versions` edit | accepted quotes render read-only | migration 0012/0013 | a disabled save button doesn't stop a forged/replayed request if the endpoint itself would accept it |
| 10 | Contract immutability | `trg_lock_accepted_contract_version`, `document_hash` | no post-accept `UPDATE` path | accept endpoint requires exact version+hash match | contract viewer read-only once accepted | hash-mismatch test | — |
| 11 | Audit immutability & minimization | `trg_audit_log_readonly`; no `UPDATE`/`DELETE` grant for any role | denies `UPDATE`/`DELETE` universally, owner included | `writeAuditEvent()` sole insert path, redacts before insert | audit UI is read-only | `server/audit/log.ts` | even an owner-facing "delete log entry" control would be inert — no DB path exists, which is the point |
| 12 | Audit reads are audited | — | — | `GET /api/audit-logs` writes `AUDIT_LOG_ACCESSED` in the same transaction | persistent "this page is logged" note | integration test | — |
| 13 | No silent scope expansion | (implied by #9) | — | change-request approval is the only path touching post-accept amounts | change-request flow is the only "more work" entry point | acceptance test | — |
| 14 | No auto-refund on dispute | `refunds.approved_by NOT NULL` | only founder/owner sessions may insert | dispute-open never writes `refunds`; no job does either | dispute UI has no refund action | `12` §2.5 | a combined "resolve + refund" button would be a UI design bug the DB constraint neutralizes |
| 15 | Idempotent messages | `unique(conversation_id, sender_id, client_message_id)` | — | retried POST returns the existing row, not an error | composer treats resend as transparent | `12` §2.8 | client-side double-click guards don't survive a network-level retry |
| 16 | Deterministic ordering | server-assigned `created_at` authoritative | — | client re-fetches canonical order on reconnect | UI renders server order, never local send order | reconnect/gap-fill test | — |
| 17 | Reconciled file lifecycle | `files.lifecycle_state` | — | `fn_reconcile_file_lifecycle` scheduled job | — | induced-drift test | — |
| 18 | Backup independence | — (infra) | — | export job targets an out-of-account destination | — | restoration drill | — |
| 19 | Credential isolation | — | — | secrets only in Cloudflare/Supabase store, injected at deploy | — | CI bundle-grep (Phase 10) | — |
| 20 | Migration-only schema | — | — | CI requires migrations; no console DDL access | — | branch protection + CI | — |

---

## 6. Database implementation inventory

**Enums actually created as Postgres `enum` types** (per `02_DATABASE_SPEC.md`): `project_status` (16 values, §5), `service_status` (`available`/`company_capability`/`coming_soon`, §4), `file_category` (6 values, §9), `file_lifecycle_state` (3 values, §9).

**[NEEDS DECISION — flagged, not silently resolved]** `02_DATABASE_SPEC.md` §0 states the global convention *"Enum values are implemented as Postgres `enum` types... never free-text, for anything representing a controlled status,"* but the given schema only actually creates 4 enum types. Every other controlled-vocabulary column — `quotes.status`, `payments.status`, `milestones.status`/`client_response`, `contracts.status`/`contract_versions.state`, `disputes.status`, `change_requests.status`, `invoices.status`, `refunds.status`, `testimonials.visibility`, `organizations.kind`, `projects.commercial_model`/`delivery_model`/`waiting_on`, `notification_preferences.channel`/`type`, `service_agreements.infrastructure_ownership_model` — is declared `text` with the allowed values only documented in a comment. This isn't necessarily wrong (Postgres `enum` types are painful to extend — adding a value requires a migration and, pre-PG12, can't run in the same transaction as its use), but it's an unflagged gap between stated convention and actual schema. **[RECOMMENDATION]** keep these as `text` for extensibility, but add an explicit `CHECK (col IN (...))` constraint on every one of them — this gets the DB-level integrity the stated convention wants without the enum-alteration cost, and should be treated as a required addition during Phase 1 migration authoring, not an optional nicety.

**Tables (57 total), grouped exactly as `02_DATABASE_SPEC.md` §1–§12 and mapped to the migration files in §1 above.** Full column lists are in the spec — this inventory adds the migration/RLS mapping the spec doesn't itself state.

| Migration file | Tables | RLS pattern applied |
|---|---|---|
| `0001_identity_and_access.sql` | `profiles`, `system_owners`, `roles`, `permissions`, `role_permissions`, `user_roles`, `security_events` | `profiles`: self + team read; `system_owners`: no direct writes (fn only); `security_events`: self + owner/founder read |
| `0002_organizations.sql` | `organizations`, `organization_members` | member-of-org read; `org_admin`/founder write |
| `0003_clients_and_catalog.sql` | `client_profiles`, `client_contacts`, `service_categories`, `services`, `technologies`, `service_technologies` | client tables: org-scoped; catalog tables: public read, founder write |
| `0004_projects.sql` | `projects`, `project_members`, `project_requirements`, `project_status_history`, `project_tasks` | org-member read (via `projects.organization_id`); `project_tasks` team-only, never client-facing RLS |
| `0005_commercial.sql` | `quotes`, `quote_versions`, `quote_items`, `contracts`, `contract_versions`, `invoices`, `invoice_line_items`, `payments`, `payment_allocations`, `payment_proofs`, `refunds`, `disputes`, `change_requests`, `service_agreements` | org-member read; team/founder write; `payments`/`quote_versions`/`contract_versions` writes routed through functions per §5 |
| `0006_milestones.sql` | `milestones`, `milestone_deliverables`, `milestone_reviews`, `revision_requests` | org-member read; assigned team member or founder write |
| `0007_communication.sql` | `conversations`, `conversation_members`, `messages`, `message_edits`, `message_attachments` | `conversation_members`-scoped read/write |
| `0008_files.sql` | `files`, `file_access` | explicit-grant read; owner/uploader + founder/admin write |
| `0009_notifications.sql` | `notification_events`, `notifications`, `notification_preferences` | self-scoped; `notification_events` is system-write-only |
| `0010_administration.sql` | `audit_logs`, `system_settings`, `support_actions`, `job_runs` | `audit_logs`: owner/founder read, no write grant at all; `system_settings`: public read of non-sensitive keys, owner/founder write |
| `0011_public_content.sql` | `portfolio_projects`, `portfolio_media`, `testimonials`, `team_members`, `site_content` | public read where `visibility='public'`; founder write |
| `0012_functions_and_triggers.sql` | (no new tables) | defines `fn_transition_project_status`, `fn_verify_payment`, `fn_grant_owner`, `fn_reconcile_file_lifecycle`, `trg_lock_verified_payment`, `trg_lock_accepted_quote_version`, `trg_lock_accepted_contract_version`, `trg_audit_log_readonly` |
| `0013_rls_policies.sql` | (no new tables) | the actual `CREATE POLICY` statements for every table above, following §14's pattern |
| `0014_seed_data.sql` | (no new tables) | `roles` (6 rows), `permissions` (one per §3.3 capability), `role_permissions` wiring, one `organizations` row (`kind='dalolx'`), bootstrap `system_owners` row |

**Indexes beyond PK/unique** (new synthesis — not explicit in `02`, derived from the RLS and query patterns above): `organization_id` on every org-scoped table (`projects`, `payments`, `testimonials`); `project_id` on every project-scoped table; `(conversation_id, created_at)` on `messages` for cursor pagination (`06` §3); `status` (or the `text` equivalent) on `projects`, `payments`, `milestones` for queue views (`09`/`18` payment-verification and founder-overview queues); `(entity_type, entity_id)` on `audit_logs`; partial index on `files(lifecycle_state) WHERE lifecycle_state <> 'active'` to keep the reconciliation job's scan cheap as the table grows.

**Views:** **[RECOMMENDATION]** none required for MVP scale (a 3-founder team, early client volume) — the founder payment queue, overview stat cards, and audit-log filters are all servable by direct parameterized queries against the indexes above. Revisit if/when query complexity in the founder dashboard grows past what's comfortable inline.

**Scheduled/reconciliation functions:** `fn_reconcile_file_lifecycle` (Invariant 17); the job-runner dispatch table from `01` §7 (`on_hold_reminder`, `milestone_reminder`, `file_cleanup`, `notification_retry`, `email_retry`, `backup_export`, `invitation_expiry`) — implemented as **one** Cloudflare Cron Trigger dispatching to `src/server/jobs/runner.ts`, not one trigger per job type, per `01` §7's own **[RECOMMENDATION]** to consolidate given Workers Free's per-account Cron Trigger cap.

**Append-only structures:** `project_status_history`, `security_events`, `quote_versions` (post-accept), `contract_versions` (post-accept), `payment_allocations`, `audit_logs`, `notification_events`, `message_edits`, `job_runs`.
**Fully immutable (frozen, not just accumulating) once a state is reached:** `quote_versions` (once `accepted_at` set), `contract_versions` (once `state='accepted'`), `payments` (`amount`/`currency`/`method` once `status='verified'`), `audit_logs` (always, from insert).

**Missing timestamps vs. the stated global convention** *("every table has `created_at`, `updated_at`" — Master Spec §6; "on every table that represents a created entity" — `02` §0)*: the schema snippets for `contracts`, `milestones`, and `invoices` omit `created_at`/`updated_at` even though all three are mutable, created entities (a contract has draft→sent→accepted states; a milestone's `status`/`client_response` change over time; an invoice moves `issued→partially_paid→paid→void`). **[NEEDS DECISION → resolved as a correction]** add both columns to all three in the actual migration files (done below in §Scaffold) — this is a safe, non-architectural completeness fix, not a design change.

---

## 7. API implementation inventory

`03_API_CONTRACTS.md` already specifies auth/authz/validation/business-rules/errors per endpoint in full — this inventory does not repeat that. It adds the three columns the source doc leaves implicit: **idempotency**, **audit event name**, and **invariant linkage**, plus a confidence tag. "Tag" = [CONFIRMED] (endpoint + behavior explicitly in the spec), [RECOMMENDATION] (endpoint implied by the data model / referenced elsewhere but not contract-specified in `03`), [NEEDS DECISION] (a real gap).

**Auth & account** — all [CONFIRMED] (`03` §1): `register` (not idempotent, `409` on duplicate email), `verify-email` (idempotent — re-using a spent token fails safely, no state change), `login`/`logout` (not idempotent by nature), `password-reset/request` (idempotent — never reveals whether the email exists), `password-reset/confirm` (single-use, revokes other sessions), `reauthenticate` (short-lived step-up token, not idempotent). Audit: every row writes `security_events`.

**Organizations & clients** — [CONFIRMED] (`03` §2), all audited on write.

**Projects, quotes, contracts, milestones, disputes, change requests** — [CONFIRMED] (`03` §3/§4/§6/§7), with the idempotency guards already explicit in the source: `quotes/:id/respond` (idempotent no-op on identical repeat accept), `contracts/:id/accept` (hash-mismatch triggers a `409`, not a silent accept of stale content — Invariant 10), `milestones/:id/approve` (idempotent no-op if already approved), `milestones/:id/deliver` (re-delivery allowed, logged distinctly, not idempotent by design). Every write here maps to an Invariant-9/10/13-tagged audit event.
**[NEEDS DECISION]** Master Spec §7.3 names `POST /api/disputes` (opening a project-level dispute not tied to a specific milestone) as a representative contract, but `03_API_CONTRACTS.md` §7 only specifies `POST /api/disputes/:id/resolve`. The *creation* endpoint for a non-milestone dispute is referenced but never fully contracted — add it in Phase 3/4 following the same auth/authz shape as `milestones/:id/dispute`, scoped to `project_id` instead.

**Payments & invoices — highest scrutiny** (`03` §5, all [CONFIRMED]): `payments/:id/verify` — **idempotency is explicit and load-bearing**: a second verify attempt is a safe `409` no-op, never a double-count (Invariant 4); writes `ADMIN_APPROVED_PAYMENT` (action name only, per Invariant 11 minimization). `payments/:id/reject` — idempotent guard, `409` if already decided. `payment-allocations` — not idempotent (each allocation is a distinct event), but over-allocation is rejected by a DB check (Invariant 9-adjacent), `422`. `refunds` — never automatic (Invariant 14), `approved_by` required, `critical`-class audit event.

**Files** (`03` §8, [CONFIRMED]): `upload-url` not idempotent (issues a fresh presigned URL each call); `:id/complete` is effectively idempotent (re-calling with the same verified object is safe); `download-url` not idempotent by nature (fresh short-lived URL each call), audited for sensitive categories only, per Invariant 8 + minimization.

**Messaging** (`03` §9, [CONFIRMED]): `conversations/:id/messages` — **the idempotency contract is the whole point of Invariant 15**: retried sends with the same `client_message_id` return the existing row, treated as success (`409` is explicitly *not* surfaced as an error to the caller). Edits/deletes are not idempotent but are append-safe (edit history retained).

**Notifications** (`03` §10, [CONFIRMED]): all self-scoped, no audit event needed (notifications aren't sensitive actions themselves — they're records of other actions' side effects).

**Reviews & portfolio** (`03` §11, [CONFIRMED]): `testimonials/:id/publish` requires `client_consent_given=true`, `422` otherwise — audited.

**Team & administration** (`03` §12, [CONFIRMED]): `system-owners/transfer` — the single most sensitive endpoint in the platform; not idempotent, `critical`-class audit, notifies all founders. `GET /api/audit-logs` — **self-referentially audited**, per Invariant 12, in the same transaction as the read.

**[NEEDS DECISION → resolved as an addition]** No document contracts an endpoint for reading/writing `system_settings` values (`default_deposit_percent`, `on_hold_reminder_days`, rate-limit thresholds, etc.), despite every one of those values being described as "configurable via `system_settings`, not hard-coded" in at least six other documents. Add `GET /api/system-settings` (owner/founder read) and `PATCH /api/system-settings/:key` (owner-only for security-sensitive keys, founder-permitted for operational ones per Master Spec §8.3's "some founder-editable" note) in Phase 2 or 3 — every later phase that claims a value is "configurable" is only true once this exists.

---

## 8. UI implementation inventory

Full state detail (loading/empty/error/success/permission-denied/mobile/accessibility/realtime) for every page already exists in `09_DASHBOARD_UI_SPEC.md` and, for the 9 anchor screens, `18_UI_SCREEN_SPEC.md` — not repeated here. This inventory is the **routing + access + data + mutation** layer those documents don't themselves state as a flat list. Routes marked *(inferred)* aren't given an explicit path in the spec package; they follow the `/dashboard`, `/team`, `/owner` convention the spec **does** establish explicitly (`09` §3 gives `/team/payments` and `/owner/audit-logs` directly).

### Public

| Page | Route | Access | Key data | Mutations | Docs |
|---|---|---|---|---|---|
| Landing | `/` | public | `services`, `portfolio_projects`, `team_members`, `site_content` | none (CTA links to `/contact`) | `18` §1, `19` worked example |
| Services | `/services` | public | `service_categories`,`services`,`technologies` | none | `18` §2 |
| Portfolio index | `/portfolio` | public | `portfolio_projects WHERE visibility='public'` | none | `18` §3 |
| Case study | `/portfolio/[slug]` | public | one `portfolio_projects` row + `portfolio_media` | none | `18` §3 |
| About / Team | `/about` *(inferred)* | public | `team_members` | none | Master §10.1 |
| Contact / intake | `/contact` | public → creates account | none read; writes `organizations`+`projects`+`project_requirements` | `POST /api/projects` (atomic account+request creation) | `01` §3, `03` §3 |
| Legal pages | `/legal/[doc]` *(inferred)* | public | `site_content` (versioned legal docs) | none | Master §15 |

### Client dashboard (`/dashboard/**`, org-scoped, Invariant 3)

| Page | Route | Key data | Mutations | Notable state |
|---|---|---|---|---|
| Dashboard home | `/dashboard` | pending-action cards, active projects, unread count | none (router page) | realtime pending-card updates (`18` §4) |
| Projects list | `/dashboard/projects` | org's `projects` | `POST /api/projects` (new request) | empty state = "submit first request" |
| Project detail | `/dashboard/projects/[id]` | full project + milestones + quote + files + conversation link | approve quote, respond to milestone, open dispute, submit change request | cross-org access → non-revealing 404 (`18` §5) |
| Milestones | `/dashboard/projects/[id]/milestones` | `milestones` for the project | approve/request-revision/dispute (only while `milestone_review`) | actions absent, not disabled, outside that state |
| Payments | `/dashboard/payments` | `invoices`,`payments` history | `POST /api/payments`, `/payments/:id/proof` | field-level validation on proof submission |
| Messages | `/dashboard/messages`, `/dashboard/messages/[id]` | `conversations` the user belongs to | send message, attach file | reconnect banner on realtime drop (`18` §6) |
| Files | `/dashboard/files` | org-visible `files` via `file_access` | upload (where permitted), request download URL | never a raw file URL rendered |
| Notifications | `/dashboard/notifications` | own `notifications` | mark read, edit preferences | Critical items can't be silenced |
| Profile/Settings | `/dashboard/settings` | own `profiles`,`client_profiles` | edit profile, change password, request deletion | deletion request ≠ full erasure (§4.5) |
| Support | `/dashboard/support` | FAQ/contact content | submit support request | — |

### Internal — team (`/team/**`, founder-tier+, compact density)

| Page | Route | Key data | Mutations | Notable state |
|---|---|---|---|---|
| Overview | `/team` | pending requests/payments/disputes, recent activity | none (router) | queue counts realtime |
| Requests | `/team/requests` | `projects WHERE status IN (submitted,under_review)` | move to consultation, send quote | — |
| Project detail | `/team/projects/[id]` | full project, all team-visible fields | assign members, update status, manage milestones | founder: all · engineer: assigned-only (once hired) |
| Tasks | `/team/tasks` *(inferred, per-project filter)* | `project_tasks` | create/assign/update | internal-only, never client RLS-visible |
| Clients | `/team/clients` | `organizations WHERE kind='client'` + history | suspend/restrict | — |
| Payments (verification queue) | `/team/payments` | `payments WHERE status='submitted'` + proof detail | verify/reject (two-step confirm, `18` §7) | race-condition-safe: disabled once another founder acts |
| Contracts | `/team/contracts` | `contracts`/`contract_versions` per project | generate, request re-acceptance on material change | — |
| Team | `/team/team` | members, roles, invitations | invite, assign role (founder-tier requires owner) | — |
| Portfolio management | `/team/portfolio` | `portfolio_projects` drafts | create/edit/publish, set visibility | no-fabrication rule enforced editorially, not by schema |
| Reports | `/team/reports` | revenue, completion rate, workload | export CSV | — |
| Messages | `/team/messages/[id]` | membership-scoped conversations | send, attach | same component as client-side (`20` §3) |
| Notifications | `/team/notifications` | own notifications | mark read, preferences | — |
| Settings | `/team/settings` | own profile + org settings (founder-scoped) | edit | — |

### Internal — owner (`/owner/**`, Joey only — **absent from nav for everyone else**, not shown-disabled)

| Page | Route | Key data | Mutations | Notable state |
|---|---|---|---|---|
| System settings | `/owner/settings` | `system_settings` | edit (deposit %, reminder periods, rate limits) | reauth step-up required |
| Roles & permissions | `/owner/roles` | `roles`/`permissions`/`role_permissions` | modify grants, approve founder-tier assignments | reauth step-up required |
| Audit logs | `/owner/audit-logs` | `audit_logs`, paginated | export | **every page load writes `AUDIT_LOG_ACCESSED`** (Invariant 12), persistent on-page note |
| Security | `/owner/security` | `security_events`, active sessions | force logout, lock account | reauth step-up required |

---

## 9. Security architecture

**Trust boundaries, outermost to innermost:**
```
Browser (fully untrusted)
   │  — no service-role key, no direct DB access, only Supabase anon key + short-lived session
   ▼
Cloudflare Worker / Next.js Route Handler (semi-trusted — runs Dalolx's own code, but every request
   still re-proves identity + authorization; holds secrets only in `src/server/**`)
   │  — RBAC check (what can this role do) + org/project-scoped check (what can THIS user touch)
   ▼
Supabase RLS (the database's own trust boundary — enforced even if the Worker layer has a bug)
   │
   ▼
SECURITY DEFINER functions (fn_verify_payment, fn_transition_project_status, fn_grant_owner,
   fn_reconcile_file_lifecycle) — the ONLY paths that touch the highest-risk columns
   │
   ▼
Postgres data / R2 object bytes (never reachable except through the above)
```
R2 is a **parallel** boundary, not nested inside Postgres: a presigned URL is issued only after the Worker walks the full authorization chain (`01` §5, Invariant 8), and it expires in minutes, not days.

**Authentication:** Supabase Auth (email+password, optional Google OAuth `[RECOMMENDATION, NEEDS DECISION — Master Spec §24 item 6]`); short-lived access + refresh token; refresh revocable server-side on suspension (a suspended account's *existing* session dies immediately, not just future logins).
**Authorization:** two independent layers per Invariant 0 — RBAC (`roles`/`permissions`) answers "what can this role do," RLS + server re-checks answer "can this user touch this row." Neither is trusted alone.
**RLS:** on every table with client-facing exposure, no exceptions (`02` §14 pattern, `04` §4).
**Tenant isolation:** `organizations`/`organization_members` is the sole access boundary for client data (Invariant 3) — never a bare `client_profiles.user_id` check, which was last year's model and is explicitly corrected in v1.1.
**Owner protection:** `system_owners` table, function-gated writes only, reauthentication step-up required before any owner-tier mutation (`04` §6).
**Founder permissions:** equal to each other, `approved_by` NOT NULL enforced at the DB level for founder-tier `user_roles` rows (Invariant 2).
**Server-only secrets:** service-role Supabase key and R2 credentials live only in `src/server/**`, enforced at build time with the `server-only` npm package so a Client Component import fails the build rather than shipping the secret.
**Cloudflare secrets:** injected via Wrangler secret bindings at deploy time, never in `.env` files committed to the repo (Invariant 19).
**R2 access / presigned URLs:** PUT URLs minutes-scoped for upload; GET URLs short-lived and re-issued per request after the full authorization chain (Invariant 8); the sole exception is `portfolio_public`, served via a stable public URL by explicit design.
**Audit logs:** append-only, no UPDATE/DELETE grant for any role including owner (Invariant 11); reads on `audit_logs` are themselves audited (Invariant 12); payloads are minimized — action name + entity ID, never a duplicated record or raw sensitive content.
**Sensitive data handling — payment screenshots & contract documents:** both are `files` rows under `payment_evidence`/`contract_legal` categories, subject to the identical `file_access`-grant + presigned-URL flow as any other private file — no special-cased "just serve it" path exists for either, deliberately.
**Environment isolation / production credentials:** single environment (§13 below), so code review + CI are the *only* pre-production gate — this makes CI correctness (Phase 0/10) more load-bearing than in a multi-environment setup, not less important because "there's no staging to catch it."
**Caching:** public/marketing pages cacheable at Cloudflare's edge (no per-user data ever on those routes); authenticated dashboard data never edge-cached, standard short-lived client-side revalidation only (`01` §9).
**Realtime authorization:** Supabase Realtime private/authorized Broadcast channels — a client cannot subscribe to a conversation channel without a real `conversation_members` row, checked the same way the REST endpoint would (Invariant 7 applied to the transport layer, not just the initial page load).
**Rate limiting:** registration, login, password reset, project submission, message sending, file upload — thresholds configurable via `system_settings` (`04` §7); **[NEEDS DECISION]** no default numeric values are given anywhere in the package — Phase 2/3 must pick real starting numbers as seed data, not leave the columns empty.
**Backup security:** independent destination outside the primary Supabase/R2 account boundary (Invariant 18); backup credentials never in a general-purpose repo, including GitHub, "which is not by itself a secure vault for sensitive production values" (`11` §5, quoted for emphasis since it's an easy trap).

---

## 10. Testing strategy

| Category | Tooling *(blueprint-level [RECOMMENDATION], not spec-mandated)* | Location | Covers |
|---|---|---|---|
| Unit (business-rule functions) | Vitest | `tests/unit/` mirroring `src/domain/` | `fn_transition_project_status` validator, allocation math, reconciliation checks — pure, no I/O |
| Domain/state-machine | Vitest | `tests/unit/projects/state-machine.test.ts` | every edge in `05` §2's transition table, plus every *rejected* edge (the "anything not listed" rule) |
| Database/RLS | pgTAP (runs inside real Postgres, not mocked) | `supabase/tests/rls/` | one file per table: query *as* each role, assert exact row set — `12` §3's core method |
| API | Vitest + local Supabase | `tests/integration/` | endpoint ↔ DB per `03_API_CONTRACTS.md`, one directory per resource |
| Authorization | pgTAP + integration | `supabase/tests/rls/`, `tests/integration/*/authz.test.ts` | RBAC + RLS combined, per role |
| Integration (full flows) | Vitest | `tests/integration/` | multi-endpoint chains (submit → quote → accept → pay → deliver) |
| Messaging | Vitest + a realtime test harness | `tests/integration/messaging/` | idempotency (`12` §2.8), ordering, reconnect/gap-fill |
| File lifecycle | Vitest against a real (test) R2 bucket or local S3-compatible emulator | `tests/integration/files/` | upload→complete→download chain, induced-drift reconciliation |
| Payment integrity | Vitest + pgTAP | `tests/integration/payments/`, `supabase/tests/functions/` | `12` §2.1, double-verify idempotency, over-allocation rejection |
| UI (component) | Vitest + Testing Library | co-located with components | every state in `16` §5's default→...→mobile list |
| End-to-end | Playwright | `tests/e2e/` | the full commercial chain, `08` §1, at real viewport widths (phone-first) |
| Deployment smoke | a post-deploy CI step hitting the live Worker | `.github/workflows/deploy.yml` | public site 200s, `/api/health` (add this — not in spec, trivial), auth flow reachable |
| Invariant acceptance | maps directly onto `12_TESTING_ACCEPTANCE_SPEC.md` §2 | `tests/e2e/` + `supabase/tests/` | every Given/When/Then in `12` §2.1–2.10, cross-referenced against §5 above |

**Every critical invariant → concrete scenario** is already fully written as Given/When/Then in `12_TESTING_ACCEPTANCE_SPEC.md` §2 (10 scenarios covering Invariants 1,2,3,4,5,7,8,9,14,15,16) — this blueprint does not rewrite them, it assigns them file homes above. Invariants without a `12`§2 scenario (6, 10, 11, 12, 13, 17, 18, 19, 20) get one named in §5's "Tests" column and should gain an explicit `12`§2.11+ entry during Phase 1/10 authoring so the acceptance doc stays the single canonical list (per `14_CROSS_DOCUMENT_CONSISTENCY.md`'s own philosophy) rather than this blueprint becoming a second, competing test-scenario source.

---

## 11. Infrastructure & deployment

**Environment reality:** `01_SYSTEM_ARCHITECTURE.md` §11 is explicit and **[CONFIRMED — updated]**: **one environment, Production.** This directly overrides a generic "Dev → Local → Staging → Production" template. **What this does *not* mean:** individual contributors still need *some* way to iterate without touching live client data — that's a personal, ephemeral Supabase CLI local instance (`supabase start`, Docker-based local Postgres+Auth+Storage emulation) per developer machine, never a shared "staging" tier, and never a substitute for code review/CI as the actual gate. This distinction (personal local dev vs. a shared staging environment) is worth stating explicitly since the spec's "no staging" line could otherwise be over-read as "no local iteration either," which isn't what it says.

| Component | Count | Detail |
|---|---|---|
| Supabase project | 1 (production) | Postgres + Auth + Realtime; **not** used for object storage (R2 owns that role exclusively, `01` §1) |
| R2 bucket | 1 (production) | Presigned direct-to-R2 upload/download only, never proxied through the Worker |
| Cloudflare Workers | 1 deployment target via OpenNext | `main` merge → CI → build → deploy **is** the release (`01` §2) — no manual promotion step |
| Secrets | Cloudflare Worker secret bindings + Supabase project secrets | Supabase URL/anon key/service-role key, R2 access credentials, Resend API key — injected at deploy, never in `.env` committed |
| GitHub Actions | `ci.yml` (every PR): lint, typecheck, unit+integration+RLS tests, migration dry-run against an ephemeral local Postgres | `deploy.yml` (on `main`): build → OpenNext → `wrangler deploy`, then the deployment-smoke step from §10 |
| Migrations | numbered files in `supabase/migrations/`, applied by the deploy pipeline | no manual production console DDL (Invariant 20) — restrict console access to read-only for non-owner roles as a Phase 0 setting |
| Rollback | **[NEEDS DECISION → resolved as a recommendation]** the spec doesn't state a rollback strategy for a bad direct-to-prod deploy | Application layer: Cloudflare Workers supports instant rollback to a previously-deployed version — use it. Database layer: write every migration to be additive-first (new columns/tables nullable or defaulted; drop old columns only in a *later* migration once no deployed code references them) so an application-layer rollback never lands on an incompatible schema |
| Backups | scheduled export (GitHub Actions or Supabase's own scheduled backup) to an independent destination outside the primary account (Invariant 18); R2 critical categories (`contract_legal`,`payment_evidence`,`final_deliverable`) backed up separately from the DB export | `11` §5 |
| Scheduled jobs | one Cloudflare Cron Trigger → `src/server/jobs/runner.ts` dispatcher, not one trigger per job type (`01` §7 **[RECOMMENDATION]**, driven by Workers Free's per-account trigger cap) | |
| Observability | structured JSON logs with a correlation ID per request; error tracking with stack traces; uptime checks on the public site + payment-verification + project-intake paths; alerting on job-runner failures, email failures, R2 upload failures, realtime disconnect spikes, elevated error rates | `01` §10 — hard rule: never log secrets, tokens, full screenshots, or raw message content |
| Domain | not finalized (**[PENDING — BUSINESS]**, Master §24 item 5) | architecture is config-driven, no hard-coded hostname anywhere — grep for literal domain strings as a Phase 0/10 CI check |
| Production verification | Phase 11 DoD: real restoration drill into a **separate temporary project** (never overwrite production to test a restore) | `11` §8 |

---

## 12. Implementation order (for a coding agent starting from an empty repo)

1. **Phase 0** — scaffold repo, wire CI/CD, provision the one production Supabase project + R2 bucket, deploy a hello-world route.
   > **CHECKPOINT A — stop and verify:** a real production URL is live; `git log` and the repo contain zero secrets. Do not write a single migration until this is true.
2. **Phase 1** — author migrations `0001`–`0014` in the order given in §6, writing the pgTAP RLS tests *alongside* each migration (not after all of them). Add the `CHECK` constraints from §6's enum-vs-text finding and the missing `created_at`/`updated_at` columns from the same section as part of this pass, not as a later cleanup.
   > **CHECKPOINT B — the most important checkpoint in the build:** run the complete RLS test matrix (unauthenticated, client A, client B, engineer, founder, owner × every table). 100% pass, verified by actually running it, before Phase 2 starts. Every later phase's security assumption depends on this being *true*, not merely *written*.
3. **Phase 2** — auth flows, RBAC seed data, owner bootstrap wired to `fn_grant_owner`, reauthentication step-up.
   > **CHECKPOINT C:** `12` §2.4 and §2.9 pass against real auth flows (not mocks).
4. **Phase 3** — organizations, projects, quotes, contracts.
   > **CHECKPOINT D:** walk one project by hand, purely via API calls, from `SUBMITTED` to `APPROVED` with a deposit invoice created. If this requires touching the database directly at any step, something in the phase is incomplete.
5. **Phase 4** — payments, invoices, allocations, milestones, disputes, refunds, change requests. Add the `POST /api/disputes` gap-fill and `system_settings` endpoints from §7 here.
   > **CHECKPOINT E — second most important checkpoint:** `12` §2.1/2.3/2.5 pass for real; the double-verify idempotency guard and the over-allocation rejection are both exercised by an actual test run, not asserted from reading the trigger SQL. Do not begin any payment-related UI until this checkpoint is green.
6. **Phase 5** — presigned file upload/download, reconciliation job.
   > **CHECKPOINT F:** induce a real drift (delete an R2 object out-of-band) and confirm the scheduled job detects and resolves it in a test run.
7. **Phase 6** — conversations, messages, realtime.
   > **CHECKPOINT G:** kill a realtime connection mid-session, send a message from a second session, reconnect the first, confirm gap-fill delivers it with correct ordering.
8. **Phase 7** — notification events + fan-out across every domain implemented so far.
9. **Phases 8 and 9 in parallel** (two independent tracks — see §3's parallelizable-work note): dashboards against the now-complete API surface; public site against the catalog/portfolio tables from Phase 1.
   > **CHECKPOINT H:** every dashboard page passes a phone-width state check (loading/empty/error/permission-denied); every public page passes an SEO/Lighthouse check and the `/dashboard`,`/team`,`/owner` routes are confirmed excluded from `sitemap.xml`/`robots.txt`.
10. **Phase 10** — full `12_TESTING_ACCEPTANCE_SPEC.md` §2 run, rate-limit verification, secrets-in-bundle grep, targeted auth/authz/payment-path review.
    > **CHECKPOINT I — production go/no-go, hard gate:** every Given/When/Then in `12` §2 passes. No service-role credential appears anywhere in the built client bundle. Do not proceed to Phase 11 on a partial pass.
11. **Phase 11** — backup automation live and drilled, `system_settings` populated with real operational values, legal-document placeholders versioned, launch.

---

## 13. Architecture consistency audit

Genuine findings from reading all 24 documents end-to-end — not a restatement of the invariants, and not hidden.

1. **Staging tension.** A generic implementation-planning template (including the one used to request this blueprint) naturally assumes Dev→Staging→Prod. `01_SYSTEM_ARCHITECTURE.md` §11 explicitly closes that off — single production environment, **[CONFIRMED — updated]**. Resolved in favor of the architecture doc throughout this blueprint (§11's "environment reality" note explains what still exists in its place — personal local dev, not a shared staging tier).
2. **A phase list already exists.** `13_IMPLEMENTATION_PLAN.md` in the package already gives a Phase 0–11 dependency-ordered plan with DoD per phase. This blueprint adopts its structure verbatim rather than inventing a competing numbering — a second phase list would itself violate the package's own single-canonical-source philosophy.
3. **Enum-vs-text inconsistency (the largest concrete gap found).** `02_DATABASE_SPEC.md` §0 states controlled-status columns are "never free-text," but only 4 of roughly 20 controlled-vocabulary columns are actual Postgres `enum` types — the rest are `text` with the allowed values only in a comment. Flagged in §6 above with a resolution recommendation (`CHECK` constraints), not silently normalized either direction.
4. **Missing `created_at`/`updated_at`** on `contracts`, `milestones`, `invoices` — inconsistent with the stated global convention. Flagged in §6, resolved as an additive migration fix.
5. **`organization_members.org_role` capability differences are named but not specified.** Four values (`org_admin`/`project_contact`/`billing_contact`/`technical_contact`) are defined, but no document states what a `billing_contact` can see that a `technical_contact` can't (e.g., does a technical contact see payment history? does a billing contact see message threads?). **[NEEDS DECISION]** — the RLS pattern in `02` §14 grants access at the *organization* level, which means today, functionally, every `org_role` sees the same data; if that's intentional, the four values are currently cosmetic and should be documented as such; if differentiated access is intended, it needs its own RLS refinement pass before Phase 1 closes.
6. **Client project-access scoping is slightly underspecified.** `projects.organization_id` plus `organization_members` implies *any* member of a client org can see *all* of that org's projects — consistent with §2's stated goal, but no document explicitly rules out a narrower per-project grant for large client orgs with many projects and role-restricted staff. Not a contradiction, but worth a one-line confirmation before Phase 1's RLS ships either way.
7. **`payments.organization_id`, not `project_id`.** This is a deliberate, correct design (one payment can be allocated across multiple invoices/projects for the same org) — flagged here only so an implementer doesn't "helpfully" add a `project_id` FK to `payments` out of habit, which would silently break the multi-project-allocation model.
8. **Direct-message (`conversations.type='direct'`) organizational boundary isn't stated.** Nothing confirms or forbids a DM between a team member and a specific client contact vs. team-internal-only DMs. **[NEEDS DECISION]** — low risk either way, but should be an explicit line in `04_AUTH_SECURITY_SPEC.md` or `06_MESSAGING_NOTIFICATION_SPEC.md` before DMs ship in Phase 6.
9. **Rate-limit and reminder-period default *values* are never given** — every document correctly says "configurable via `system_settings`, not hard-coded," but none proposes starting numbers. Phase 2/14-seed needs real defaults chosen, not empty configuration.
10. **No API contract for `system_settings` itself**, despite six-plus documents treating its values as runtime-editable. Flagged and resolved as an addition in §7.
11. **"Response-time reporting" is referenced but never specified.** Master Spec §5.3 (parenthetically), the design-strategy doc §5, and `18_UI_SCREEN_SPEC.md`'s messaging-analytics field all reference "response-time tracking/framing" as if it's defined elsewhere — but no document in this package defines what counts as a response, the measurement window, storage, or a founder-facing surface for it. Master Spec §5.3's phrasing ("§9 in prior interview") suggests this was defined in a discovery conversation that isn't part of this package. **[NEEDS DECISION]** — needs either a short new spec addendum or an explicit "not built in MVP, referenced too early" decision before the messaging-analytics field in Phase 6/8 is implemented.
12. **No rollback strategy stated** for a bad direct-to-production deploy, given the single-environment model removes the usual staging safety net. Flagged and resolved as a recommendation in §11 (Workers version rollback + additive-first migrations).
13. **Contract-acceptance → file-access grant isn't stated as automatic.** Nothing explicitly says accepting a contract auto-grants the client `file_access` to that contract's `document_file_id` — worth confirming as an explicit side effect of `POST /api/contracts/:id/accept` in Phase 3, or a client could accept a contract and then be unable to retrieve their own copy.
14. **A minor terminology note, already self-resolved by the package.** Master Spec §3.2's role table lists "owner" as a row for readability, while `02_DATABASE_SPEC.md` explicitly clarifies it is *not* a literal `roles` table row. `14_CROSS_DOCUMENT_CONSISTENCY.md` already confirms this correction propagated everywhere — noted here only so an implementer skimming Master Spec §3.2 in isolation doesn't accidentally seed an `'owner'` row into `roles`.

No dependency cycles were found in the phase graph (§3), no screen in `09`/`18` lacks a corresponding API contract in `03`, and no invariant in `00_SYSTEM_INVARIANTS.md` lacks at least a proposed enforcement layer in §5 above.

