# Dalolx — Master Platform Specification (v1.1 / MVP)

**Status:** Implementation-ready — business/product authority
**Prepared for:** Dalolx founding team (Joey, Adonis, third founder)
**Purpose:** Single source of truth for **what** Dalolx is and the business rules governing it. This document is not implementation code and does not itself contain full technical detail — the *how* lives in the companion architecture package below, which expands every section here into implementation-ready detail. Where this file and a companion doc appear to disagree, this file wins on **business rules**; the companion docs win on **technical mechanism** implementing those rules.

## v1.1 changelog (corrections from v1.0)

- §3.2 owner identification rewritten: single authoritative `system_owners` record replaces the earlier dual-source (`is_owner` flag + email comparison) approach — see `00_SYSTEM_INVARIANTS.md` and `02_DATABASE_SPEC.md`.
- §10.3 file access rewritten to specify presigned R2 URLs and a direct browser-to-R2 upload path, plus an orphan-reconciliation requirement — see `07_FILE_STORAGE_SPEC.md`.
- §21 cost posture rewritten: removed the "effectively $0" framing in favor of documented per-provider free-tier constraints (including Supabase's inactivity pausing and lack of automatic backups on the free plan) — see `01_SYSTEM_ARCHITECTURE.md` §7.
- §9/§21 realtime messaging clarified: Postgres is the message system of record; Supabase Realtime (private/authorized Broadcast channels) is transport only, never the source of truth — see `06_MESSAGING_NOTIFICATION_SPEC.md`.
- §22 RPO/RTO reclassified from "pending" to **[RECOMMENDATION — MVP operational target]**, since a real default was already proposed and should not be presented as unresolved.
- New requirement threaded through §6/§11: an **organization/tenant model** (not just `client_profiles`) is now required so a client company with multiple employees is representable — see `02_DATABASE_SPEC.md` §2.
- New requirement: monetary columns are `NUMERIC`, never floating point — see `02_DATABASE_SPEC.md` §7.
- New requirement: quotes and contracts are version-immutable once accepted — see `02_DATABASE_SPEC.md` §6, `08_PAYMENT_COMMERCIAL_SPEC.md`.

## Companion document map

This master spec is **Document 00**. It is not rewritten or replaced by the documents below — they expand it.

| Doc | Covers |
|---|---|
| `00_SYSTEM_INVARIANTS.md` | System-wide laws that must never be violated, plus the threat model |
| `01_SYSTEM_ARCHITECTURE.md` | Runtime architecture, request/upload/realtime/notification lifecycles, environment/deploy pipeline, observability |
| `02_DATABASE_SPEC.md` | Full PostgreSQL schema: types, constraints, indexes, RLS, functions, triggers, migrations |
| `03_API_CONTRACTS.md` | Every endpoint's auth/authz/validation/business-rule/side-effect/error contract |
| `04_AUTH_SECURITY_SPEC.md` | Auth lifecycle, RBAC, owner authority, abuse controls, secrets |
| `05_PROJECT_WORKFLOW_SPEC.md` | Full state-machine expansion of §5 |
| `06_MESSAGING_NOTIFICATION_SPEC.md` | Full expansion of §9/§12 — delivery semantics, transport vs. truth |
| `07_FILE_STORAGE_SPEC.md` | Full expansion of §10 — presigned URLs, lifecycle, reconciliation |
| `08_PAYMENT_COMMERCIAL_SPEC.md` | Full expansion of §2/§11 — allocation model, immutability, versioning |
| `09_DASHBOARD_UI_SPEC.md` | Full expansion of §8 — every page's states, components, mobile behavior |
| `10_PUBLIC_SITE_SEO_PORTFOLIO.md` | Full expansion of §18/§19 |
| `11_AUDIT_BACKUP_RECOVERY_SPEC.md` | Full expansion of §16/§22 — backup independence, recovery runbooks |
| `12_TESTING_ACCEPTANCE_SPEC.md` | Given/When/Then acceptance criteria for every critical workflow |
| `13_IMPLEMENTATION_PLAN.md` | Dependency-ordered build sequence with definitions of done |
| `14_CROSS_DOCUMENT_CONSISTENCY.md` | Canonical-source map confirming no document contradicts another |

## Document control legend

Every requirement in this document is tagged so implementers never confuse tiers:

| Tag | Meaning |
|---|---|
| **[CONFIRMED]** | A decision the founders explicitly made. Build exactly this. |
| **[RECOMMENDATION]** | A technical best-practice suggested by this spec because no explicit rule was given. Sensible default — build it, but it's not sacred; flag before deviating. |
| **[ROADMAP]** | Explicitly future/optional. The architecture must not be blocked by it, but it is **not** an MVP deliverable. Do not build the UI/logic for this now. |
| **[PENDING — LEGAL]** | Requires real legal review before production launch (jurisdiction-dependent). Build the technical structure; leave the exact wording as a placeholder. |
| **[PENDING — BUSINESS]** | A genuinely open business decision not yet made. Do not silently invent an answer — implement the structure so the value is configurable, not hard-coded. |

Unless tagged otherwise, everything in this document is **[CONFIRMED]**.

---

## Table of contents

1. Executive overview
2. Business model & commercial structure
3. Roles & permission matrix
4. Authentication & account lifecycle
5. Project lifecycle (state machine)
6. Database schema
7. API architecture & contracts
8. Dashboards — page-by-page specification
9. Messaging system
10. File storage & lifecycle
11. Payments, quotes, contracts, invoices
12. Notifications architecture
13. Disputes & scope-change control
14. Reviews & testimonials
15. Legal & commercial documents
16. Audit logging
17. Security model
18. SEO & public site requirements
19. Portfolio architecture
20. Mobile / PWA requirements
21. Tech stack & infrastructure
22. Backup & disaster recovery
23. Roadmap — explicitly out of MVP scope
24. Open pending decisions

---

## 1. Executive overview

Dalolx is a professional software engineering company operating as a client-facing service platform, built by three founders (Joey, Adonis, and a third founder) who currently perform all engineering roles themselves. The platform is simultaneously:

- The **public face** of a real engineering company (marketing site, portfolio, service catalog).
- The **operational system** clients use to request work, pay, track progress, and communicate.
- The **internal system** the team uses to manage requests, projects, milestones, payments, and clients.
- The **architectural foundation** for a future hybrid marketplace where verified external developers join the ecosystem — without that marketplace being MVP.

Three principles govern every decision in this document:

1. **Trust and quality control first.** Clients hire "Dalolx," not an individual developer. Internal team structure is invisible to clients.
2. **The company must never be financially exposed by its own platform.** Refunds, scope, and payment rules default to protecting completed/committed work, not automatically pleasing an unhappy client.
3. **Small now, extensible later.** Every schema, permission, and workflow is designed so the company can grow from 3 founders to a multi-role team to a marketplace without a rebuild — but nothing from those future stages is implemented now.

---

## 2. Business model & commercial structure

### 2.1 Company structure

Dalolx operates as an **agency**: clients contract with the company, not with an individual developer. Internally, projects are assigned to founders/team members by skill, availability, and requirements. **[ROADMAP]** A hybrid marketplace layer (external verified developers) is architected for, not built.

### 2.2 Target clients

Local Ethiopian and international clients, without geographic restriction: SMBs, startups, organizations needing custom systems, and individuals. The platform must not assume a single geography, currency, or language.

### 2.3 Services offered

The public service catalog must distinguish three states per service, never blurring them:

| State | Meaning |
|---|---|
| `available` | Team can genuinely deliver this today |
| `company_capability` | Offered by the company as a whole, delivered by whichever founder/future hire has the skill |
| `coming_soon` | Publicly listed as a direction, not yet deliverable — must be visually distinct, never implying completed past work |

Initial catalog (each a row in `service_categories` / `services`, see §6):

- **Web Development** — business websites, web apps, full-stack systems, dashboards/portals, e-commerce, custom platforms
- **AI Integration** — integrating AI into existing apps, LLM/API integrations, AI workflows/assistants, AI-driven automation
- **Automation** — business process automation, workflow automation, API integrations, internal tooling
- **API & Backend Engineering** — REST/API development, backend systems, auth systems, business logic, integrations
- **Database Design** — relational design, schema architecture, data modeling, query optimization
- **Cybersecurity** — security testing, vulnerability assessment, *authorized* penetration testing, security review. **[CONFIRMED]** Marketing copy and service descriptions must explicitly frame this around authorization/legitimate engagement; Dalolx must never market or perform unauthorized intrusion testing.
- **UI/UX** — interface design, UX design, design systems, responsive interfaces, dev-ready UI specs

**[CONFIRMED]** Dalolx must never claim expertise or completed work the team cannot genuinely evidence. Service/portfolio content is subject to the "no fabrication" rule in §19.

### 2.4 Commercial models (per project)

Every project (`projects.commercial_model`) records exactly one of:

- `fixed_project` — clearly defined scope, fixed price
- `custom_quote` — large/complex systems, bespoke quote
- `hourly_consulting` — billed by time
- `retainer` — recurring ongoing engagement

Independently, every project also records a **delivery model** (`projects.delivery_model`) — these two fields are separate and must never be conflated in the schema:

- `build_and_handoff` — Dalolx builds, transfers agreed deliverables after full payment, client operates independently. Optional maintenance sold separately.
- `build_and_manage` — Dalolx builds **and** continues hosting/maintaining/monitoring/supporting. This is a distinct recurring service, never assumed included in the original dev price. **[RECOMMENDATION]** Represent this as a `service_agreements` record linked to the project, with its own billing cycle field, even though **[ROADMAP]** automated recurring billing itself is not MVP (MVP: manually invoiced recurring cycles, same manual payment-proof flow as one-off payments).
- `hybrid` — starts as one, explicitly convertible to the other. The system must support a `build_and_handoff → build_and_manage` conversion action that creates a new `service_agreements` record without altering the original project's historical financial data.

The contract (see §15) must explicitly state who owns: hosting, domains, deployment, infrastructure, backups, post-delivery maintenance, security, third-party subscriptions, future changes. This is a required, non-optional contract field set — never left implicit.

### 2.5 Pricing & price visibility

- Public pages describe services, technology expertise, portfolio, and process — **never** list exact prices. Pricing is quote-based, decided after understanding requirements.
- Pricing model is chosen per project (§2.4) after intake.

### 2.6 Deposit & milestone structure

- **[CONFIRMED]** Default initial deposit: **50%** of quoted price, stored as a configurable value (`system_settings.default_deposit_percent`), not hard-coded. A specific quote/contract can override it.
- Remainder is normally split into milestone payments defined per-project (`milestones.amount`, sequential, must sum to `quotes.total_amount` minus deposit already collected — enforced at quote-approval time, not just UI validation).
- Small projects may use full-upfront or full-on-completion instead of deposit+milestones — this is a per-quote choice, not a platform-wide rule.

### 2.7 Change / scope control

No team member begins meaningful out-of-scope work merely because a client asks in chat. Formal flow:

```
Change Request → Scope Analysis → Estimate → Client Approval → Quote/Milestone Adjustment → Development
```

`change_requests` record: requested change, reason, estimated effort, estimated cost, timeline impact, affected milestone, approval/rejection state, timestamps, responsible team member. The **project agreement itself** must define, per project, what counts as included work vs. revision vs. bug fix vs. change request vs. new feature vs. out-of-scope — this is a contract field, not a global constant, because it varies by engagement.

### 2.8 IP & deliverables ownership — **[CONFIRMED]**

Final ownership/transfer of agreed deliverables occurs **only after full payment** under the agreement. Until then:

- Dalolx retains ownership/control of unpaid deliverables to the extent legally permitted.
- The client holds only the access/use rights the agreement explicitly grants.
- Source code, production credentials, deployment credentials, proprietary assets, and final deliverables are **not** transferred prematurely unless specifically agreed otherwise in writing.

The contract must distinguish: client-owned materials, Dalolx pre-existing IP, third-party/open-source components, newly created project deliverables, licenses granted, and the final ownership-transfer trigger. **[PENDING — LEGAL]** Exact IP clause language depends on applicable jurisdiction(s) and must be reviewed before launch.

### 2.9 Refunds, cancellation & protection — **[CONFIRMED]**

Governing principle: **payment for completed work, committed development time, approved milestones, and non-recoverable expenses is not automatically refundable merely because the client changes their mind.**

The system must be able to represent and distinguish these situations at the data level (not just in prose policy):

| Situation | Default financial behavior |
|---|---|
| Client cancels before work begins | Refund depends on whether planning/consultation work was already performed (tracked via `project_status_history`) |
| Client cancels after development begins | Completed work + committed work is protected (non-refundable) |
| Client cancels after approving a milestone | That milestone is non-refundable |
| Client requests out-of-scope work | Routed through Change Request (§2.7), never silently absorbed |
| Client repeatedly withholds required info | Project can move to `ON_HOLD` (waiting_on = client) without penalizing the team's timeline commitments |
| Team fails to deliver per agreed scope | Manual review; appropriate remedy decided case-by-case |
| Client disputes legitimate completed work | Routed through Disputes (§13), never auto-refunded |

Every project requires a written agreement before development begins. **[CONFIRMED]** V1 does not require e-signature — the platform generates/stores the agreement document and records the client's explicit in-platform acceptance (document, version, user, timestamp — see §15). **[PENDING — LEGAL]** Final Terms of Service / refund language must be reviewed for every jurisdiction Dalolx operates in before production launch.


---

## 3. Roles & permission matrix

### 3.1 Design principle

**Socially/operationally equal, unequal only where security architecture requires a root authority.** All three founders appear identically in every normal UI surface — no visible hierarchy, no "lower trust" badge, no differently-styled founder cards. Internally, the authorization layer distinguishes one root owner account.

### 3.2 Roles (schema-level, not all active on day one)

| Role | Active in MVP? | Notes |
|---|---|---|
| `owner` | Yes — Joey only | One account. See §3.2.1 — authority resolves to a single immutable server-side record, never a client-editable attribute, and never a raw email comparison performed on every request. |
| `founder` | Yes — Adonis, third founder | Equal to each other. Cannot alter Joey's or each other's founder-level status. |
| `admin` | Schema-ready, unused | Future hire — operations, not founder-level |
| `project_manager` | Schema-ready, unused | Future hire |
| `engineer` | Schema-ready, unused | Future hire. Today, founders act in this capacity via `project_members`, not a separate role grant |
| `designer` | Schema-ready, unused | Future hire |
| `client` | Yes | Self-registered |
| `external_developer` | **[ROADMAP]** | Marketplace role, not built in MVP — table/enum value reserved so it doesn't require a migration later |

### 3.2.1 Owner authority — single source of truth

**[CONFIRMED — corrected in v1.1]** The original design used two overlapping signals (an `is_owner` boolean on `profiles`, plus a comparison against Joey's account email). That is two sources of truth for the platform's single highest-risk permission, which is exactly the kind of ambiguity this spec exists to prevent. The corrected model:

- `roles`/`permissions`/`role_permissions`/`user_roles` (§6) handle **all normal authorization** — this is standard RBAC and covers founder/admin/PM/engineer/client permissions.
- A separate, minimal table — `system_owners` (`user_id`, `granted_at`, `granted_by`, effectively immutable after initial bootstrap) — is the **sole authoritative record** of root owner authority. Every server-side check for the highest-risk actions in §3.3 queries this record, never a role flag and never a raw email string.
- The verified email `joyeanil23@gmail.com` is used **only once**, at initial deployment, to bootstrap-associate Joey's account with the `system_owners` record. After that bootstrap step, authorization never re-compares an email on each request — email is an identity attribute for account recovery/notification purposes, not a security mechanism.
- Changing `system_owners` itself (transferring root authority) is treated as the single most sensitive operation in the platform: it cannot be performed by RBAC-level permissions at all, requires the existing owner's explicit action, and produces a `critical`-class audit event. See `00_SYSTEM_INVARIANTS.md` and `04_AUTH_SECURITY_SPEC.md`.

### 3.3 Permission matrix

Derived from the founders' actual rules, not the illustrative example given during discovery. Legend: **✓** full access · **F** founder-level (Adonis/third founder — equal to each other) · **Own** limited to the user's own records · **Assigned** limited to projects the user is a member of · **—** no access.

| Capability | Owner (Joey) | Founder (Adonis/3rd) | Admin* | PM* | Engineer* | Client |
|---|---|---|---|---|---|---|
| System configuration | ✓ | Limited | — | — | — | — |
| Manage founder accounts (add/remove/alter founder status) | ✓ | — | — | — | — | — |
| Invite team members | ✓ | ✓ | Limited | — | — | — |
| Assign roles to new hires | ✓ | ✓ | — | — | — | — |
| Manage clients (view/search/suspend) | ✓ | ✓ | ✓ | Limited | — | Own |
| Manage all projects | ✓ | ✓ | ✓ | ✓ | Assigned | Own |
| Create/send quotes | ✓ | ✓ | ✓ | ✓ | — | — |
| Approve/reject payment proofs | ✓ | ✓ | ✓ | Limited | — | Submit only |
| Issue refunds | ✓ | ✓ | — | — | — | Request only |
| View financial/revenue data | ✓ | ✓ | Limited | Limited | — | Own |
| Manage payment method configuration | ✓ | Limited | — | — | — | — |
| Resolve disputes | ✓ | ✓ | Limited | — | — | Open only |
| Manage security settings | ✓ | Limited | — | — | — | — |
| Suspend/remove any user | ✓ | ✓ | Limited | — | — | — |
| Emergency administrative actions | ✓ | — | — | — | — | — |
| Manage site/portfolio/testimonial content | ✓ | ✓ | ✓ | — | — | — |
| View audit logs | ✓ | ✓ | Limited | — | — | — |
| Access project messaging | ✓ | ✓ | ✓ | Assigned | Assigned | Own project |

*Admin/PM/Engineer rows describe the permission grants the schema supports; these roles are unassigned until Dalolx makes its first hire.

**[CONFIRMED]** Any action that changes founder-level permissions requires Joey's owner authorization regardless of which founder initiates it. **[CONFIRMED]** Authorization is enforced server-side and at the database layer (Supabase Row Level Security) for every sensitive operation — hiding a button in the frontend is never treated as a security control.

---

## 4. Authentication & account lifecycle

### 4.1 Registration & verification

1. Client registers (email + password, or OAuth — see §17) and lands in an **unverified** state.
2. Unverified accounts can: complete their profile, browse public pages, see a verification prompt.
3. Unverified accounts **cannot**: submit a project request, access project communication, upload files, submit payment proof, or perform any sensitive action.
4. On email verification, full client dashboard functionality unlocks automatically.

### 4.2 Login / logout / sessions

- Standard email+password via Supabase Auth, with **[RECOMMENDATION]** optional OAuth (Google) to reduce friction for international clients.
- Session expiration: **[RECOMMENDATION]** short-lived access token + refresh token pattern (Supabase default), refresh token revocable server-side on suspension.
- Logout invalidates the session server-side, not just client-side token deletion.

### 4.3 Password reset

Standard secure token-based reset via email, single-use, time-limited token, all attempts logged in `security_events`.

### 4.4 Team member onboarding

Team members are **never self-registered**. Flow:

1. An authorized founder (Adonis/third founder) or Joey sends an invitation with a pre-selected role.
2. The invitee cannot choose their own role — the inviter sets it, and the system records `invited_by`.
3. Invitation is a one-time, expiring link (**[RECOMMENDATION]** 7-day expiry, single use, invalidated after acceptance or expiry).
4. High-privilege roles (founder-level or above) additionally require Joey's explicit authorization to issue, even if Adonis or the third founder initiates the invite.

### 4.5 Account suspension & deletion

| Action | Who can trigger | Effect |
|---|---|---|
| Client account deactivation | Client (self) or team (admin action) | Login blocked; data untouched; reversible |
| Client deletion request | Client (self, via settings) | Personal data anonymized/deleted where possible; financial, contractual, dispute, and legally-required records **retained** per §16/§22 retention rules — deletion is never total erasure of business records |
| Team/founder account suspension or deletion | Owner/founder-authorized only | Never self-service for team accounts |

The system explicitly distinguishes, as separate states/events (not one "deleted" flag): **deactivation**, **deletion request**, **anonymization**, and **legally-required record retention**.


---

## 5. Project lifecycle (state machine)

`projects.status` is a controlled enum, never a free-form string. All transitions go through backend validation; invalid transitions are rejected with an explicit error, never silently coerced.

### 5.1 States

| State | Meaning |
|---|---|
| `SUBMITTED` | Client submitted the initial request |
| `UNDER_REVIEW` | Team evaluating requirements/feasibility/resources/risk |
| `CONSULTATION` | Additional discussion needed before a quote can be produced |
| `QUOTE_SENT` | Scope, cost, timeline, milestones presented to client |
| `AWAITING_APPROVAL` | Client deciding on the proposal |
| `APPROVED` | Client accepted proposal + agreement |
| `DEPOSIT_PENDING` | Awaiting verification of the required initial payment |
| `IN_PROGRESS` | Deposit verified, active development underway |
| `MILESTONE_REVIEW` | A milestone was delivered, awaiting client review |
| `REVISION_REQUESTED` | Client requested in-scope changes |
| `MILESTONE_APPROVED` | Client accepted the milestone; project proceeds |
| `ON_HOLD` | Paused for a defined reason (see §5.3) |
| `DISPUTED` | Disagreement requiring team review (see §13) |
| `COMPLETED` | All agreed work delivered |
| `CLOSED` | Final admin/payment/recordkeeping complete |
| `CANCELLED` | Formally terminated |

### 5.2 Transition rules

- Every transition writes an immutable `project_status_history` row: previous state, new state, actor, timestamp, reason, supporting metadata.
- `ON_HOLD` and `DISPUTED` are **side-states** — they record the state the project will return to (`resume_state`) so pausing a project never loses its place in the pipeline.
- `DEPOSIT_PENDING → IN_PROGRESS` may only be triggered by a verified payment event, never manually by a team member without an underlying `payments` record reaching `verified` status (prevents accidental "start work with no payment" clicks).

### 5.3 `ON_HOLD` — waiting-reason tracking

Every `ON_HOLD` record captures `waiting_on ∈ {client, team, payment, external_dependency}`. This is required so the team is never held accountable (e.g., in response-time reporting, §9 in prior interview) for delays it did not cause.

**[CONFIRMED]** Automated reminder/escalation ladder (periods configurable in `system_settings`, not hard-coded):

1. Configurable inactivity period elapses → automated reminder to the waiting party.
2. Continued inactivity → second reminder + escalation flag raised internally.
3. Longer inactivity → project flagged for manual team review; team decides to keep waiting, cancel, or otherwise resolve. **The system never auto-cancels.**

### 5.4 Milestone delivery & client acceptance workflow

Full feature spec (using the required deep-dive template):

- **Purpose:** Give clients a formal, auditable way to accept or contest delivered work, and prevent silence from being misread as legal acceptance.
- **Users:** Assigned team member (marks delivered), Client (reviews).
- **Preconditions:** Milestone exists, project is `IN_PROGRESS`, milestone not already approved.
- **Data:** `milestones.delivered_at`, `first_review_deadline` (derived from the project agreement's review-period term), `reminders_sent`, `client_response ∈ {pending, approved, revision_requested, disputed}`, `escalation_status`.
- **UI:** Team: "Mark as Delivered" action with deliverable notes + file attachments. Client: milestone detail view with Approve / Request Revision / Raise Dispute actions, each requiring a reason (for revision/dispute).
- **Actions:** `mark_delivered`, `approve_milestone`, `request_revision`, `raise_dispute`.
- **Permissions:** `mark_delivered` — assigned team member or founder. Response actions — the project's client only.
- **Backend behavior:** On `mark_delivered`, sets `first_review_deadline` and schedules reminder jobs. On `approve_milestone`, transitions project to `MILESTONE_APPROVED` and unlocks the next milestone's payment request if applicable. **[CONFIRMED]** Silence is never auto-interpreted as approval unless the specific project agreement expressly states that rule **and** it is legally appropriate for that jurisdiction — **[PENDING — LEGAL]**.
- **Database impact:** Updates `milestones`, inserts `project_status_history`, may insert `revision_requests` or `disputes`.
- **Notifications:** Client notified on delivery (Important); team notified on client response (Important); escalation notice (Critical) if deadline lapses without response.
- **Audit events:** `MILESTONE_DELIVERED`, `MILESTONE_APPROVED`, `MILESTONE_REVISION_REQUESTED`, `MILESTONE_DISPUTED`.
- **Errors/edge cases:** Client attempts to approve an already-approved milestone (reject, idempotent no-op with a clear message); team attempts to mark delivered twice (allow, but log a re-delivery event distinctly from the first).
- **Security considerations:** Only the project's actual client (via `project_members`/client linkage) may respond — enforced via RLS, not just UI role checks.
- **Future extension:** **[ROADMAP]** Client e-signature on milestone acceptance for higher-value contracts.


---

## 6. Database schema

**Conventions (apply everywhere, no exceptions):** PostgreSQL/Supabase is the authoritative source of truth · `snake_case` tables/columns · table names are **plural** (`projects`, `milestones`) · UUID primary keys (`id`) · explicit foreign keys with `ON DELETE` behavior specified per relationship · every table has `created_at`, `updated_at` · status/enum fields use Postgres `enum` types or a lookup table, never free-text · no duplicated sources of truth (e.g., a project's current status lives only on `projects.status`; `project_status_history` is an append-only log, not a second source of truth).

### 6.1 Identity & access

| Table | Key fields | Notes |
|---|---|---|
| `profiles` | `id (FK auth.users)`, `full_name`, `display_name`, `avatar_url`, `phone`, `locale` | 1:1 with Supabase `auth.users`. Owner status is **not** a column here — see `system_owners` in §3.2.1 / `02_DATABASE_SPEC.md` |
| `roles` | `id`, `key` (owner/founder/admin/pm/engineer/designer/client), `label` | Seed data |
| `permissions` | `id`, `key`, `description` | Fine-grained capability keys, e.g. `payments.verify` |
| `role_permissions` | `role_id`, `permission_id` | Join |
| `user_roles` | `user_id`, `role_id`, `invited_by`, `granted_at` | A user can hold one primary role; founder-level grants require owner approval (`approved_by`) |
| `security_events` | `id`, `user_id`, `event_type`, `ip`, `user_agent`, `metadata`, `created_at` | Login attempts, password resets, suspicious activity |

### 6.2 Clients

| Table | Key fields |
|---|---|
| `client_profiles` | `user_id (FK profiles)`, `company_name`, `country`, `preferred_currency`, `preferred_language` |
| `client_contacts` | `id`, `client_id`, `name`, `role`, `email`, `phone` — supports multiple contacts per client org |

### 6.3 Services (public catalog)

| Table | Key fields |
|---|---|
| `service_categories` | `id`, `name`, `slug`, `description`, `sort_order` |
| `services` | `id`, `category_id`, `name`, `slug`, `description`, `status ∈ {available, company_capability, coming_soon}` |
| `technologies` | `id`, `name`, `icon_url` |
| `service_technologies` | `service_id`, `technology_id` |

### 6.4 Projects

| Table | Key fields |
|---|---|
| `projects` | `id`, `client_id`, `title`, `description`, `status` (§5 enum), `commercial_model`, `delivery_model`, `resume_state`, `waiting_on`, `created_at` |
| `project_members` | `project_id`, `user_id`, `role_on_project` (lead/contributor), `assigned_at` |
| `project_requirements` | `project_id`, `business_goal`, `required_features`, `preferred_technology`, `estimated_budget`, `expected_timeline`, `attachments` |
| `project_status_history` | `id`, `project_id`, `from_status`, `to_status`, `actor_id`, `reason`, `metadata`, `created_at` — append-only |
| `project_tasks` | `id`, `project_id`, `title`, `assignee_id`, `status`, `due_date` — internal task tracking, not client-visible by default |

### 6.5 Milestones

| Table | Key fields |
|---|---|
| `milestones` | `id`, `project_id`, `title`, `amount`, `sequence`, `status`, `delivered_at`, `first_review_deadline`, `reminders_sent`, `client_response`, `escalation_status` |
| `milestone_deliverables` | `id`, `milestone_id`, `file_id`, `notes` |
| `milestone_reviews` | `id`, `milestone_id`, `reviewer_id`, `decision`, `comment`, `created_at` |
| `revision_requests` | `id`, `milestone_id`, `requested_by`, `description`, `status`, `resolved_at` |

### 6.6 Commercial

| Table | Key fields |
|---|---|
| `quotes` | `id`, `project_id`, `total_amount`, `currency`, `exchange_rate`, `exchange_rate_source`, `deposit_percent`, `status`, `sent_at`, `responded_at` |
| `quote_items` | `id`, `quote_id`, `description`, `amount` |
| `contracts` | `id`, `project_id`, `document_id (FK files)`, `version`, `accepted_by`, `accepted_at` |
| `invoices` | `id`, `project_id`, `milestone_id (nullable)`, `amount`, `currency`, `status`, `issued_at`, `due_at` |
| `payments` | `id`, `invoice_id`, `method`, `amount`, `currency`, `status ∈ {submitted, verified, rejected}`, `submitted_at`, `verified_by`, `verified_at` |
| `payment_proofs` | `id`, `payment_id`, `screenshot_file_id`, `transaction_reference`, `amount_claimed`, `method`, `transaction_datetime` |
| `refunds` | `id`, `payment_id`, `amount`, `reason`, `approved_by`, `status` |
| `disputes` | `id`, `project_id`, `milestone_id (nullable)`, `opened_by`, `reason`, `description`, `status`, `resolution`, `resolved_at` |
| `change_requests` | `id`, `project_id`, `requested_by`, `description`, `reason`, `estimated_effort`, `estimated_cost`, `timeline_impact`, `affected_milestone_id`, `status`, `decided_by`, `decided_at` |
| `service_agreements` | `id`, `project_id`, `type ∈ {build_and_manage}`, `billing_cycle`, `status`, `started_at` — recurring/managed-service tracking |

### 6.7 Communication

| Table | Key fields |
|---|---|
| `conversations` | `id`, `project_id (nullable for DMs)`, `type ∈ {project, direct}` |
| `conversation_members` | `conversation_id`, `user_id`, `joined_at` |
| `messages` | `id`, `conversation_id`, `sender_id`, `body`, `edited_at`, `hidden_at (user-facing soft delete)`, `created_at` |
| `message_attachments` | `id`, `message_id`, `file_id` |

**[CONFIRMED]** `message_reactions` — not built in MVP; schema leaves room via a nullable extension table rather than a column on `messages`.

### 6.8 Files

| Table | Key fields |
|---|---|
| `files` | `id`, `owner_id`, `project_id (nullable)`, `category ∈ {temporary_working, payment_evidence, contract_legal, final_deliverable, portfolio_public, internal_operational}`, `storage_key (R2)`, `filename`, `content_type`, `size_bytes`, `lifecycle_state ∈ {active, scheduled_for_deletion, deleted}`, `created_at` |
| `file_access` | `id`, `file_id`, `user_id`, `granted_by`, `granted_at` — explicit grant table; a file is never accessible merely by URL knowledge (§10) |

### 6.9 Notifications

| Table | Key fields |
|---|---|
| `notifications` | `id`, `user_id`, `type`, `priority ∈ {critical, important, normal}`, `title`, `body`, `link`, `read_at`, `created_at` |
| `notification_preferences` | `user_id`, `channel ∈ {in_app, email, telegram(future)}`, `type`, `enabled` |

### 6.10 Administration

| Table | Key fields |
|---|---|
| `audit_logs` | `id`, `actor_id`, `action`, `entity_type`, `entity_id`, `result`, `metadata`, `previous_value`, `new_value`, `retention_class ∈ {critical, financial, security, operational}`, `created_at` |
| `system_settings` | `key`, `value`, `updated_by`, `updated_at` — e.g. `default_deposit_percent`, `on_hold_reminder_days` |
| `support_actions` | `id`, `admin_id`, `target_user_id`, `reason`, `started_at`, `ended_at` — controlled impersonation/support-session log (§17) |

### 6.11 Public content

| Table | Key fields |
|---|---|
| `portfolio_projects` | `id`, `title`, `client_type`, `problem`, `solution`, `services`, `technologies`, `results`, `timeline`, `visibility ∈ {public, confidential}`, `case_study_body` |
| `portfolio_media` | `id`, `portfolio_project_id`, `file_id`, `caption` |
| `testimonials` | `id`, `client_id (nullable if anonymized)`, `project_id`, `rating_fields (jsonb)`, `written_feedback`, `visibility ∈ {internal, public, rejected}`, `client_consent_given` |
| `team_members` | `id`, `user_id`, `public_title`, `bio`, `photo_file_id`, `sort_order` — public site representation, deliberately decoupled from internal role/auth data |
| `site_content` | `key`, `content (jsonb)`, `updated_by` — CMS-style editable page content |


---

## 7. API architecture & contracts

### 7.1 Architectural rules

- **Two layers of access:** (1) Supabase Data API + Row Level Security for direct, authenticated table reads/writes clients are allowed to perform themselves (e.g., a client reading their own `projects` rows); (2) secure server-side functions (Supabase Edge Functions / Cloudflare Workers) for privileged operations that must never be expressible as a raw client-side table write (payment verification, role changes, refunds, contract acceptance, invitations).
- **Service-role/secret keys are never exposed to the frontend**, under any circumstance, including debugging builds.
- Every mutation — whether via RLS-protected direct write or a server function — must define: authentication requirement, authorization requirement, input validation, business-rule validation, transaction/error handling, and audit requirement where applicable.
- Naming: REST-style resource paths for server functions (e.g., `POST /api/payments/:id/verify`), consistent with the plural table names in §6.

### 7.2 Contract pattern (applied to every endpoint below)

`Endpoint → Auth → Authz → Validation → Business rules → Side effects → Response → Errors`

### 7.3 Representative contracts (the full set follows this pattern for every domain in §6)

**`POST /api/projects` — submit a project request**
- Auth: verified client session required.
- Authz: any verified client.
- Validation: required fields per `project_requirements` (description, business goal, budget estimate, timeline, contact info); attachments validated per §10.
- Business rules: creates `projects` in `SUBMITTED`; client must be email-verified (§4.1) or request is rejected with `403 unverified_account`.
- Side effects: `project_status_history` insert; notification to founders/team (Important).
- Response: `201` with project id.
- Errors: `400` invalid payload, `403` unverified account, `429` rate-limited (prevents spam submissions).

**`POST /api/quotes/:id/send` — send a quote to client**
- Auth: team session.
- Authz: founder/PM-equivalent permission (`quotes.send`).
- Validation: `quote_items` sum equals `total_amount`; `deposit_percent` present (defaults from `system_settings` if omitted); currency + exchange rate recorded if non-default currency.
- Business rules: project must be `UNDER_REVIEW` or `CONSULTATION`; on send, project → `QUOTE_SENT`, then client action moves it to `AWAITING_APPROVAL`.
- Side effects: notification to client (Important); `project_status_history` insert.
- Errors: `409` if project not in a valid pre-quote state.

**`POST /api/payments/:id/verify` — approve a submitted payment proof**
- Auth: team session.
- Authz: `payments.verify` permission (founder/owner/admin).
- Validation: payment must be in `submitted` state; verifier records match against `payment_proofs` (amount, method, reference).
- Business rules: on verify, `payments.status → verified`; if this is the project's deposit, `projects.status: DEPOSIT_PENDING → IN_PROGRESS`; if this is a milestone payment, unlock next milestone per project rules.
- Side effects: `audit_logs` insert (`ADMIN_APPROVED_PAYMENT` — action name only, never a duplicated copy of the full payment record per §16); notification to client (Important).
- Errors: `409` if payment already verified/rejected (idempotency guard), `403` if verifier lacks permission.

**`POST /api/change-requests/:id/decide` — approve/reject a scope change**
- Auth: team session. Authz: founder-level.
- Business rules: on approval, creates/updates the relevant `quotes`/`milestones` records to reflect new scope+cost; on rejection, `change_requests.status = rejected` with reason, no financial impact.
- Side effects: audit event `CHANGE_REQUEST_APPROVED` / `CHANGE_REQUEST_REJECTED`; notification to client and assigned engineer.

**`POST /api/disputes` — open a dispute**
- Auth: client or team session, scoped to their own project.
- Business rules: creates `disputes` row; pauses the affected workflow (project → `DISPUTED`, storing `resume_state`); **never** triggers an automatic refund — financial resolution is always a subsequent, separate, manually-authorized action.
- Side effects: Critical-priority notification to founders.

**`POST /api/invitations` — invite a team member**
- Auth: founder/owner session. Authz: `team.invite`; assigning a founder-level role additionally requires `owner_approved = true`, settable only by Joey's account.
- Business rules: generates single-use, expiring token; invitee cannot self-select role.

*(Remaining endpoints for `files`, `messages`, `notifications`, `contracts`, `reviews`, `audit_logs` read/export, and `system_settings` follow the identical contract pattern — auth, authz keyed to §3's permission matrix, validation against §6's schema constraints, and audit logging for every state-changing action. Implementers should generate these directly from the schema in §6 and the workflow rules already defined per feature in §5, §10–§14, rather than treating this as an open design question.)*


---

## 8. Dashboards — page-by-page specification

Format per page: **Purpose → Displays → Actions → Permissions → Post-action behavior**

### 8.1 Client dashboard

| Page | Purpose | Displays | Actions | Permissions |
|---|---|---|---|---|
| **Dashboard (home)** | At-a-glance status | Active project cards, pending actions (e.g. "milestone awaiting your review"), unread message count | Navigate to project | Own data only |
| **Projects** | List all client's projects | Status, last activity, next action needed | Submit new request | Own |
| **Project detail** | Full project view | Status, timeline, milestones, quote, assigned team (company-branded, not individual profiles), files, linked conversation | Approve quote, respond to milestones, open dispute, submit change request | Own |
| **Milestones** | Track payment/delivery milestones | Milestone list with status, amounts, deadlines | Approve / request revision / dispute (per §5.4) | Own |
| **Payments** | Payment history + pending obligations | Invoices, payment status, deposit/milestone breakdown | Submit payment proof (screenshot + reference + amount + method + datetime, per §11) | Own |
| **Messages** | Project + direct communication | Conversations list, unread indicators | Send message, attach file | Own conversations only |
| **Files** | All files related to client's projects | Categorized file list (§10) | Upload (where permitted), download (authorized files only) | Own project files |
| **Notifications** | Notification center | Prioritized list, read/unread | Mark read, adjust preferences | Own |
| **Profile** | Personal/company info | Name, company, country, preferred currency/language | Edit | Own |
| **Settings** | Account controls | Password, notification preferences, deletion request | Change password, request deletion | Own |
| **Support** | Help/contact | FAQ, contact form, escalation path | Submit support request | Own |

### 8.2 Team dashboard (founders + future hires)

| Page | Purpose | Displays | Actions | Permissions |
|---|---|---|---|---|
| **Overview** | Operational snapshot | Pending requests, active projects, pending payments, open disputes, recent activity | — | Role-scoped visibility |
| **Requests** | Incoming project requests | New `SUBMITTED`/`UNDER_REVIEW` projects | Review, move to consultation, send quote | Founder/PM |
| **Projects** | All projects (or assigned, for future engineers) | Filterable by status/client/assignee | Assign members, update status, manage milestones | Founder: all · Engineer: assigned only |
| **Tasks** | Internal task tracking | `project_tasks` per project | Create/assign/update tasks | Assigned member or founder |
| **Clients** | Client management | Client list, project + payment history, account status | Suspend/restrict, view communication history | Founder/Admin |
| **Messages** | Same messaging system, team-side view | All conversations the user is a member of | Send, attach files | Membership-scoped |
| **Payments** | Payment operations | Pending payment proofs queue, verification history | Verify/reject proof, issue refund | Founder/Admin (`payments.verify`) |
| **Contracts** | Agreement management | Contract list per project, versions, acceptance status | Generate/upload contract, request re-acceptance on material change | Founder |
| **Team** | Internal team management | Member list, roles, invitations | Invite, assign role, suspend (founder-level changes require Joey) | Founder (with owner gate on founder-level actions) |
| **Portfolio** | Manage public case studies | Draft/published portfolio entries | Create/edit/publish, set visibility | Founder |
| **Reports** | Business reporting | Revenue, project performance, client acquisition, service popularity, completion rates, team workload | Export CSV | Founder/Admin |
| **Notifications** | Notification center | Same pattern as client-side | Mark read, preferences | Own |
| **Settings** | Personal + (if founder) org settings | Profile, security | Edit | Own / founder-scoped |

### 8.3 Owner/Admin dashboard

Everything in §8.2, plus:

| Page | Purpose | Displays | Actions | Permissions |
|---|---|---|---|---|
| **System settings** | Platform configuration | `system_settings` values (deposit %, reminder periods, currencies) | Edit | Owner (some founder-editable per §3.3) |
| **Roles & permissions** | RBAC management | Role/permission matrix | Modify role-permission grants, approve founder-level role assignments | Owner only for founder-level changes |
| **Audit logs** | Full audit trail | Filterable event log (§16) | Export | Owner/Founder (Admin: limited) |
| **Security** | Security posture | Recent security events, active sessions, suspicious activity flags | Force logout, lock account | Owner primarily; founder limited |
| **Financial reporting** | Full financial view | Revenue, outstanding invoices, refund history | Export | Owner/Founder |
| **Content management** | Site-wide content | `site_content` entries | Edit | Founder |
| **Marketplace management** | **[ROADMAP]** — not built | — | — | — |


---

## 9. Messaging system

- **Purpose:** Core project communication, treated as part of the business record — not a bolt-on chat widget.
- **Access gating:** Available only after registration, email verification, and an established project relationship (`conversation_members`). No general public chat.
- **MVP feature set:** real-time project chat rooms, direct messages between authorized users, file sharing/attachments, notifications, full message history.
- **Deferred to post-MVP (build after core messaging works, per founders' own call):** online presence indicators, read receipts, typing indicators, advanced @mentions. **[ROADMAP]**
- **Retention & moderation:**
  - A user can hide a message from their own view (`messages.hidden_at`), but this never deletes the underlying business record.
  - Message edits retain edit history (append-only edit log, not overwrite).
  - Administrative deletion is permitted but always logged (`audit_logs`, `retention_class = operational` unless the message is evidentiary to a dispute/payment, in which case `financial` or `critical`).
- **Realtime transport:** Postgres (`messages` table) is the sole system of record for every message. Supabase Realtime private/authorized Broadcast channels are the delivery transport only — a message exists because it was persisted, never merely because a realtime event fired. Full delivery semantics (ordering, idempotency, reconnect behavior) are in `06_MESSAGING_NOTIFICATION_SPEC.md`. Presence channel is reserved for the future presence feature, not built now.
- **File attachments:** subject to the full file rules in §10 (category = contextual, typically `temporary_working` unless explicitly marked otherwise).

---

## 10. File storage & lifecycle

### 10.1 Storage

Cloudflare R2 for object storage. **[RECOMMENDATION]** R2's free tier (10 GB-month) is treated as a working-storage budget, not an archive — see §10.4.

### 10.2 Categories & retention posture

| Category | Retention posture |
|---|---|
| `temporary_working` | Short-lived; eligible for cleanup once no longer needed by either party or on project completion |
| `payment_evidence` | Longer retention — financial record |
| `contract_legal` | Retained per legal/contractual retention policy |
| `final_deliverable` | Retention depends on delivery model (§2.4) — longer if `build_and_manage` |
| `portfolio_public` | Retained intentionally — public content |
| `internal_operational` | Never client-visible; internal retention rules |

### 10.3 Security

- No file is ever accessible by knowing its URL. Every access checks: authenticated user → project membership → file ownership/relationship → file category rules → explicit `file_access` grant.
- Use **presigned, time-limited R2 URLs** for private files — never permanent public links for confidential content. Large files (ZIP/RAR/source archives) upload and download **directly between the authenticated browser and R2**, not through the application server, per the flow in `07_FILE_STORAGE_SPEC.md`. A scheduled reconciliation job detects and resolves drift between `files` metadata and actual R2 object state (see §10.5 and `07_FILE_STORAGE_SPEC.md`).
- Portfolio/public assets are the only category served via stable public URLs by design.

### 10.4 File types, limits & validation

- Allowlist: PDF, PNG, JPG/JPEG, WEBP, ZIP, RAR, 7Z (where feasible), MD, TXT, CSV, JSON, common source-code file extensions, common office/document formats.
- Executable file types are restricted/blocked outright.
- Enforce: max file size, per-project storage cap, per-user upload rate limit, filename sanitization, content-type validation *in addition to* extension validation (never trust an extension alone).
- Files are stored outside any application-server executable path; storage is private-by-default.
- **[RECOMMENDATION]** MVP malware defense is structural (validation + no direct execution + private storage + strict access control), not a full scanning pipeline — full content/malware scanning is a **[ROADMAP]** addition as usage grows.

### 10.5 Deletion lifecycle

`active → scheduled_for_deletion → deleted`, tracked in `files.lifecycle_state` independent of the physical object's removal, since:

- Manual deletion: authorized users remove files no longer needed.
- Automatic cleanup: temporary files scheduled for deletion per retention rules (R2 lifecycle rules can expire objects, typically within ~24h of the configured expiration).
- Different categories use different rules — there is no single universal deletion policy.


---

## 11. Payments, quotes, contracts, invoices

### 11.1 Payment methods (MVP)

- **Local:** Commercial Bank of Ethiopia (CBE), Telebirr
- **International:** USDT (TRC20 network — lower fees), Payoneer
- **[CONFIRMED]** Company-controlled wallet/address for USDT (not unique per client) in v1; architecture allows adding networks/per-client wallets later without schema rework (`payments.method`, `payment_proofs.method` are enum-extensible).

### 11.2 Payment proof workflow

```
Client receives payment instructions → pays externally → uploads proof
(screenshot + transaction/reference ID + amount + method + date/time)
→ Admin/founder manually verifies → payment status updates → downstream project-state effects (§5, §7.3)
```

No automated payment processing in v1 — this is a deliberate, not a stopgap, decision, since manual verification is the trust-control mechanism while the company is small.

### 11.3 Currency & exchange rate — **[CONFIRMED]**

- Support both ETB and USD; currency depends on client location, payment method, and project agreement.
- Exchange rate is set **manually per quote**, not pulled from a live FX API in v1. Each `quotes` row records currency, amount, exchange rate, rate source/reference, and date/time.
- Once a quote is accepted, its financial terms are fixed unless a formal amendment (new quote version / change request) is made — never silently recalculated.

### 11.4 Invoicing

`invoices` are generated per deposit and per milestone (or per full-payment for small projects), linked to the relevant `quotes`/`milestones` record. Managed-service (`build_and_manage`) recurring cycles generate invoices manually against the `service_agreements` billing cycle in v1 (§2.4) — no automated recurring billing yet.

---

## 12. Notifications architecture

### 12.1 Channels

In-app (real-time, primary) + transactional email (secondary). **[ROADMAP]** Telegram channel — the architecture must not require redesign to add it (notification generation is decoupled from delivery channel via `notification_preferences`).

### 12.2 Priority tiers

| Priority | Examples |
|---|---|
| **Critical** | Payment rejection, security event, account-compromise warning, dispute opened, critical permission change, on-hold escalation |
| **Important** | New message, milestone submitted/reviewed, project status change, new payment proof, quote sent/responded |
| **Normal** | Mentions, general updates, non-critical system events |

Users have per-type notification preferences (channel opt-in/out) where appropriate — critical security/financial notifications are not fully mutable (**[RECOMMENDATION]** always deliver in-app at minimum, regardless of preference).

---

## 13. Disputes & scope-change control

### 13.1 Disputes

A dispute record (`disputes`) contains: project, milestone (if applicable), opened by, reason, description, supporting files, related messages, team decision, resolution, resolution date. Opening a dispute pauses the affected workflow (project → `DISPUTED`, `resume_state` preserved). **[CONFIRMED]** The system never auto-issues a refund on dispute creation — financial resolution is always a subsequent, manually-authorized, founder-level decision under the applicable agreement.

### 13.2 Scope-change control

Governed by §2.7's Change Request flow. The project agreement defines, per engagement, what counts as included work vs. revision vs. bug fix vs. change request vs. new feature — preventing both uncontrolled scope creep and unfairly rejecting legitimate small fixes.


---

## 14. Reviews & testimonials

- Post-completion, clients can submit structured feedback: overall satisfaction, communication, technical quality, professionalism, timeliness, written feedback (`testimonials.rating_fields` jsonb + `written_feedback`).
- **Not** an open public review system in MVP. Every review starts as internal (`visibility = internal`); Dalolx chooses to promote it to `public` (moderated) or leave it `rejected/hidden`.
- The original review is always preserved internally regardless of public display decision.
- **[CONFIRMED]** No fabricated public reviews, ever. Publishing a client's name/company/project details requires explicit recorded client consent (`testimonials.client_consent_given`).

---

## 15. Legal & commercial documents

### 15.1 Required document set (content pending legal review, structure required now)

Terms of Service · Privacy Policy · Refund/Cancellation Policy · Payment Terms · Project/Service Agreement · IP/Ownership Terms · Scope & Change Request Policy · Acceptable Use Policy · Cybersecurity Testing Authorization Terms · Managed Service/Maintenance Terms (where applicable).

### 15.2 Versioning & acceptance

- Every legal document is versioned. Acceptance records: document name, version, timestamp, user ID, relevant project, acceptance event.
- Users never re-accept an unchanged document. When material terms change, the system can require re-acceptance for affected users/projects.
- **[PENDING — LEGAL]** Exact legal wording for every document above must be reviewed for each jurisdiction Dalolx operates in before production launch. This spec defines the *system's structural requirement* to store, version, and record acceptance — not the legal content itself.

---

## 16. Audit logging

- **Event-based**, not full snapshot-based — an audit row never duplicates an entire record (e.g., `ADMIN_APPROVED_PAYMENT`, not a copy of the whole `payments` row).
- Logged domains: permissions, roles, founder accounts, payments, refunds, contracts, project state, disputes, security, client account status, file access/deletion (where appropriate), administrative actions.
- Each event: `event_id`, `actor`, `action`, `entity_type`, `entity_id`, `timestamp`, `result/status`, `metadata`, `previous_value`/`new_value` where relevant.
- **Retention classes** (`audit_logs.retention_class`): `critical`, `financial`, `security`, `operational`. Financial/security/permission/contractual/dispute events are retained longer than low-value operational events — exact periods are a **[PENDING — BUSINESS]** configuration value in `system_settings`, not hard-coded in this spec.

---

## 17. Security model

- **2FA:** not required for ordinary client users; available as an optional future toggle. **[CONFIRMED]** Founder/owner accounts require stronger protection, with Joey's account receiving the strongest available protection (**[RECOMMENDATION]** mandatory 2FA for owner + founder accounts even though optional for clients).
- Required baseline: secure authentication, email verification, password reset, session management, role-based authorization, Supabase RLS on every exposed table, server-side authorization on every privileged action, rate limiting, input validation, secure/signed file access, audit logging, protection against unauthorized role escalation, protection against IDOR/resource enumeration, secure secrets management.
- Service-role/secret credentials are **never** exposed to the frontend, under any circumstance.
- **Support/impersonation:** no unrestricted "log in as client" feature. Instead, a controlled support-session mechanism (`support_actions`) requiring explicit authorization, recording who initiated it, whose account was accessed, why, when it started, and when it ended. **[ROADMAP]** — build the schema now; the actual feature is not MVP-critical and can ship slightly after launch.

---

## 18. SEO & public site requirements

Semantic HTML, page metadata, Open Graph tags, sitemap.xml, robots.txt, canonical URLs, structured data where appropriate (e.g., Organization/Service schema), fast-loading pages, indexable service pages, indexable portfolio pages. **Private dashboards must never be indexed** (`noindex`, and excluded from sitemap/robots).

---

## 19. Portfolio architecture

Each portfolio entry (`portfolio_projects`) supports: title, client type, problem, solution, services provided, technologies, screenshots, architecture highlights, results, timeline, team contribution, full case-study body, and a `visibility` flag distinguishing `public` from `confidential` work the team can't disclose.

**[CONFIRMED]** Launch with real projects/case studies only, where publishable. If there aren't enough at launch, the portfolio section launches small/"coming soon" rather than ever displaying fabricated work — this rule is treated as inviolable, not a style preference.

---

## 20. Mobile / PWA requirements

- Fully responsive, mobile-first design across phone/tablet/laptop/desktop.
- **[CONFIRMED]** MVP mobile strategy: high-quality installable PWA. Native iOS/Android apps are **[ROADMAP]**, not built now — but push notification architecture must be chosen so it doesn't make a future native app unnecessarily difficult (**[RECOMMENDATION]** web push via a service worker now, structured so a future native app can plug into the same notification-generation backend rather than requiring a parallel system).
- Messaging in particular needs a genuinely usable mobile experience, not a desktop layout that merely reflows.


---

## 21. Tech stack & infrastructure

| Layer | Choice | Why |
|---|---|---|
| Frontend | Next.js (App Router) | Matches your full-stack/JS familiarity; strong SEO story for public pages (§18); large ecosystem |
| Deployment | Cloudflare Workers via the **OpenNext adapter** | **[CONFIRMED update]** Cloudflare's current documented path for full-stack Next.js (SSR, Route Handlers, App Router) is Workers + OpenNext — not a static Cloudflare Pages deployment. Verify the exact adapter version against Cloudflare's docs at implementation time, since this tooling moves fast |
| Backend/data | Supabase (Postgres + Auth + Storage-adjacent + Realtime) | One service covers DB, auth, RLS, and realtime messaging — minimizes the number of systems a 3-person team maintains |
| Object storage | Cloudflare R2 | Free 10 GB-month tier; lifecycle rules support the temporary-file cleanup model in §10 |
| Edge/serverless logic | Cloudflare Workers | Privileged server-side operations (§7.1) that must never run as raw client-side table writes |
| Email | Resend or Supabase's built-in SMTP | Free-tier transactional email for verification, resets, notifications |
| Source control / CI | GitHub + GitHub Actions | Free tier covers a small team; also used for the backup automation in §22 |
| Domain | Not finalized | **[CONFIRMED]** Architecture must not hard-code a specific production domain anywhere in application logic — configuration-driven so the domain can change later without restructuring the app |

**Cost posture:** designed to operate within free/low-cost tiers during development and early operation — **not** promised as free indefinitely. Each provider's current constraints must be treated as real operational limits, tracked, and revisited as the company grows: Cloudflare Workers Free currently caps daily request volume and Cron Triggers per account; R2's free allowance is a working-storage budget, not unlimited; and — critically — **Supabase's free tier can auto-pause inactive projects and does not include automatic backups**, which is exactly why `11_AUDIT_BACKUP_RECOVERY_SPEC.md` requires an independent, non-Supabase-hosted backup destination. Verify exact current limits against each provider's docs at implementation time, since free-tier terms change.

---

## 22. Backup & disaster recovery

**[CONFIRMED]** Zero/near-zero-cost automated strategy for v1, upgradeable to a dedicated paid backup service later without redesign.

| Component | Strategy |
|---|---|
| Database (Postgres/Supabase) | Scheduled export via GitHub Actions (or Supabase's own scheduled backups where available on the plan in use) to a **private** storage location |
| Object storage (R2) | **Explicitly separate from the database backup** — Supabase database backups do **not** include R2 objects. A scheduled job maintains a storage inventory/manifest and backs up critical categories (`contract_legal`, `payment_evidence`, `final_deliverable`) — not `temporary_working` files, which are disposable by design (§10.2) |
| Git repository | Standard GitHub protections (branch protection, no force-push to main) |
| Environment/secrets | Stored in Cloudflare/Supabase secret managers, never in the repo or logs; backup of secrets is a documented recovery runbook, not a copied plaintext file |
| Configuration documentation | `system_settings` and infra config documented alongside the backup runbook |

Required practices: backup verification (confirm exports are restorable, not just "ran successfully"), a written restoration procedure, retention of multiple backup versions (not just the latest), and periodic recovery testing (**[RECOMMENDATION]** quarterly, adjustable). **[RECOMMENDATION — MVP operational target, adopted]** RPO ≤ 24h / RTO ≤ 48h given the team's size — this is a concrete engineering target to build against now, not an open question; it should be tightened once revenue justifies paid backup infrastructure (full detail and disaster scenarios in `11_AUDIT_BACKUP_RECOVERY_SPEC.md`). Backups must be stored **independently of the primary infrastructure they protect** — a database export sitting inside the same Supabase project it backs up, or an unencrypted file sitting in a general-purpose GitHub repo, is not a real backup. Backup credentials must never appear in a public repository or in logs.

---

## 23. Roadmap — explicitly out of MVP scope

Everything below is architecturally anticipated (schema fields, enum values, or decoupled service boundaries already exist to support it) but **must not be built now**:

- External developer marketplace: applications, vetting states (`applicant → under_review → verified → senior/expert → suspended/rejected`), public developer profiles, skill matching, developer earnings, ratings/reviews, marketplace-side disputes.
- Advanced developer vetting (technical assessments, trial projects).
- Automated recurring billing for `build_and_manage` service agreements (v1 is manual invoicing on a recorded cycle).
- AI-assisted features: requirement analysis, project summaries, requirement-to-task decomposition, quote-estimation assistance, documentation generation, code/project knowledge assistant, client support assistant, developer matching, project risk detection, milestone progress analysis. **[CONFIRMED]** Whenever any of these ship, they must never independently make financial, contractual, permission, refund, or client-facing commitments without explicit human approval.
- Native iOS/Android applications.
- Live FX rate integration (v1 is manual per-quote).
- Full malware/content scanning pipeline for uploads (v1 is structural mitigation only).
- Public SLA commitment (v1 measures response times internally only; a public promise like "we respond within 24h" is only published once real data supports it).
- Message reactions, typing indicators, read receipts, online presence.
- Controlled support-session/impersonation feature (schema exists; feature ships shortly after launch, not day one).
- Telegram notification channel.
- 2FA as a client-facing optional feature (already recommended mandatory for owner/founders; optional-for-clients toggle is a later addition).

---

## 24. Open pending decisions

Tracked here so nothing above gets silently treated as settled when it isn't:

| # | Decision | Type | Status |
|---|---|---|---|
| 1 | Exact ToS/refund/IP legal language per jurisdiction | **[PENDING — LEGAL]** | Needs qualified legal review before production launch |
| 2 | Silence-as-acceptance rule for milestone review deadlines | **[PENDING — LEGAL]** | Only enabled if a specific agreement states it *and* it's legally valid in the relevant jurisdiction |
| 3 | Exact audit-log retention periods per class | **[PENDING — BUSINESS]** | Structure (retention classes) is built; specific day/year values are configurable, not yet chosen |
| 4 | RPO/RTO targets | **[RECOMMENDATION — adopted]** | RPO ≤ 24h / RTO ≤ 48h; no longer open, but revisit as the company grows (§22, `11_AUDIT_BACKUP_RECOVERY_SPEC.md`) |
| 5 | Final production domain | **[PENDING — BUSINESS]** | Architecture is domain-agnostic regardless of outcome |
| 6 | OAuth provider(s) beyond email/password | **[PENDING — BUSINESS]** | Google suggested as a recommendation, not confirmed |

---

*End of master specification v1.0. Any implementer encountering a decision not covered above should add it to §24 rather than inventing an answer silently.*
