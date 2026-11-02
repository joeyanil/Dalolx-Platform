# 02 — Database Specification

PostgreSQL/Supabase, expanding Master Spec §6. Governed by `00_SYSTEM_INVARIANTS.md`.

## 0. Conventions

- `snake_case`, **plural** table names, `id uuid primary key default gen_random_uuid()`.
- Foreign keys always explicit, with `ON DELETE` behavior stated per relationship (never left to default).
- Timestamps: `created_at timestamptz not null default now()` on every table that represents a created entity. `updated_at timestamptz` is added **only** where the entity is genuinely mutable in place — **[CONFIRMED — v1.1]** append-only tables (`audit_logs`, `project_status_history`, `security_events`, `payment_allocations`, historical `*_versions` tables) intentionally omit `updated_at`, since "when was this edited" is meaningless for a row that is never edited.
- **Money:** every monetary column is `numeric(19,4)`. **Never** `float`, `real`, or `double precision`, anywhere in the schema — floating point in financial data is a defect, not a style choice.
- Enum values are implemented as Postgres `enum` types (not free-text columns) for anything representing a controlled status.
- All schema changes are migration-file-only (`01_SYSTEM_ARCHITECTURE.md` §12).

## 1. Identity & access

```sql
-- profiles: 1:1 with auth.users
profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  display_name text,
  avatar_url text,
  phone text,
  locale text not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
)

-- Single authoritative owner record (Invariant 1). Expected to contain exactly one row in MVP.
system_owners (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete restrict,
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id),   -- null only for the initial bootstrap row
  bootstrap boolean not null default false      -- true only for the very first row, created by migration/seed, not app code
)
-- RLS: no INSERT/UPDATE/DELETE grant to any application role. Writes happen only via a
-- SECURITY DEFINER server function requiring the *current* owner's authenticated session
-- (except the one-time bootstrap row, created by a migration, not runtime code).

roles (id uuid pk, key text unique not null, label text not null)
-- seed values: 'founder','admin','project_manager','engineer','designer','client'
-- NOTE: 'owner' is intentionally NOT a roles row — owner authority lives only in system_owners (Invariant 1)

permissions (id uuid pk, key text unique not null, description text)
role_permissions (role_id fk, permission_id fk, primary key(role_id, permission_id))

user_roles (
  id uuid pk,
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id uuid not null references roles(id) on delete restrict,
  invited_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),   -- required (not null) when role_id = 'founder' (Invariant 2)
  granted_at timestamptz not null default now(),
  unique(user_id, role_id)
)

security_events (
  id uuid pk, user_id uuid references auth.users(id),
  event_type text not null,  -- 'login_success','login_failure','password_reset_requested', etc.
  ip inet, user_agent text, metadata jsonb,
  created_at timestamptz not null default now()
)  -- append-only, no updated_at
```

## 2. Organizations & tenancy — **[new in v1.1, replaces naive `client_profiles.company_name`]**

**Why:** a client company with multiple employees must be representable as one tenant with several authorized users, not one "user = one client" record. This is the corrected security boundary referenced by Invariant 3.

```sql
organizations (
  id uuid pk, name text not null, kind text not null, -- 'dalolx' | 'client'
  country text, preferred_currency text, preferred_language text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
)
-- Exactly one kind='dalolx' row exists — the company itself, used as the natural owner
-- of internal projects/team-member relationships.

organization_members (
  id uuid pk,
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  org_role text not null, -- 'org_admin' | 'project_contact' | 'billing_contact' | 'technical_contact'
  created_at timestamptz not null default now(),
  unique(organization_id, user_id)
)
-- MVP may have exactly one organization_members row per client organization, but the
-- schema supports many from day one — no future migration needed to add a second
-- employee to a client org.
```

`projects.organization_id` (see §4) replaces any notion of a project belonging to a single client *user*; a project belongs to an *organization*, and any authorized member of that organization can be granted appropriate access per `org_role`.

## 3. Clients

```sql
client_profiles (
  organization_id uuid primary key references organizations(id) on delete cascade,
  billing_details jsonb  -- freeform, e.g. invoicing address — not sensitive payment credentials
)

client_contacts (
  id uuid pk,
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid references auth.users(id),   -- nullable: a contact can exist before they have a login
  name text not null, role text, email text not null, phone text,
  created_at timestamptz not null default now()
)
```

## 4. Services (public catalog)

```sql
service_categories (id uuid pk, name text not null, slug text unique not null, description text, sort_order int not null default 0)
services (
  id uuid pk, category_id uuid not null references service_categories(id) on delete restrict,
  name text not null, slug text unique not null, description text,
  status service_status not null default 'coming_soon'   -- enum: available | company_capability | coming_soon
)
technologies (id uuid pk, name text not null, icon_url text)
service_technologies (service_id fk, technology_id fk, primary key(service_id, technology_id))
```

## 5. Projects

```sql
create type project_status as enum (
  'submitted','under_review','consultation','quote_sent','awaiting_approval','approved',
  'deposit_pending','in_progress','milestone_review','revision_requested','milestone_approved',
  'on_hold','disputed','completed','closed','cancelled'
);

projects (
  id uuid pk,
  organization_id uuid not null references organizations(id) on delete restrict,
  title text not null, description text,
  status project_status not null default 'submitted',
  commercial_model text not null,      -- 'fixed_project'|'custom_quote'|'hourly_consulting'|'retainer'
  delivery_model text not null,        -- 'build_and_handoff'|'build_and_manage'|'hybrid'
  resume_state project_status,         -- populated only while status in ('on_hold','disputed')
  waiting_on text,                     -- 'client'|'team'|'payment'|'external_dependency', only while on_hold
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
)
-- CHECK: resume_state and waiting_on are null unless status in ('on_hold','disputed')

project_members (
  project_id uuid references projects(id) on delete cascade,
  user_id uuid references auth.users(id) on delete restrict,
  role_on_project text not null,  -- 'lead'|'contributor'
  assigned_at timestamptz not null default now(),
  primary key(project_id, user_id)
)

project_requirements (
  project_id uuid primary key references projects(id) on delete cascade,
  business_goal text, required_features text, preferred_technology text,
  estimated_budget numeric(19,4), estimated_budget_currency text,
  expected_timeline text, attachments jsonb
)

-- Append-only audit trail of every status change (Invariant: no second source of truth for status)
project_status_history (
  id uuid pk, project_id uuid not null references projects(id) on delete cascade,
  from_status project_status, to_status project_status not null,
  actor_id uuid references auth.users(id), reason text, metadata jsonb,
  created_at timestamptz not null default now()
)  -- append-only, no updated_at

project_tasks (
  id uuid pk, project_id uuid not null references projects(id) on delete cascade,
  title text not null, assignee_id uuid references auth.users(id),
  status text not null default 'todo', due_date date,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
)  -- internal only, not exposed via client-facing RLS
```

## 6. Commercial — quotes, contracts, invoices, payments (deepest section)

### 6.1 Quotes — draft-mutable, accepted-immutable (Invariant 9)

```sql
quotes (
  id uuid pk, project_id uuid not null references projects(id) on delete cascade,
  status text not null default 'draft', -- 'draft'|'sent'|'accepted'|'rejected'|'superseded'
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
)
-- `quotes` is a mutable *container* while status='draft'. The instant it is sent and
-- accepted, the accepted terms are frozen into an immutable quote_versions row.

quote_versions (
  id uuid pk, quote_id uuid not null references quotes(id) on delete cascade,
  version_number int not null,
  total_amount numeric(19,4) not null,
  currency text not null,
  exchange_rate numeric(19,6),
  exchange_rate_source text,
  deposit_percent numeric(5,2) not null default 50.00,
  line_items jsonb not null,      -- snapshot of quote_items at acceptance time
  sent_at timestamptz, accepted_at timestamptz, accepted_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique(quote_id, version_number)
)  -- append-only once accepted_at is set — a trigger rejects UPDATE on any row where accepted_at is not null

quote_items (   -- editable while the *draft* quote is being built, pre-send
  id uuid pk, quote_id uuid not null references quotes(id) on delete cascade,
  description text not null, amount numeric(19,4) not null
)
```

### 6.2 Contracts — versioned + hashed (Invariant 10)

```sql
contracts (
  id uuid pk, project_id uuid not null references projects(id) on delete cascade,
  status text not null default 'draft'
)
contract_versions (
  id uuid pk, contract_id uuid not null references contracts(id) on delete cascade,
  version_number int not null,
  document_file_id uuid not null references files(id),
  document_hash text not null,          -- sha-256 of the exact accepted content
  state text not null default 'generated',  -- generated|sent|viewed|accepted|rejected|superseded|expired|amended
  accepted_by uuid references auth.users(id), accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique(contract_id, version_number)
)  -- append-only once state='accepted'
```

### 6.3 Invoices & payment allocation — **[new in v1.1]**

The earlier schema didn't model "what was owed → invoiced → paid → applied to what → what remains." This does:

```sql
invoices (
  id uuid pk, project_id uuid not null references projects(id) on delete cascade,
  milestone_id uuid references milestones(id),
  amount numeric(19,4) not null, currency text not null,
  status text not null default 'issued',  -- issued|partially_paid|paid|void
  issued_at timestamptz not null default now(), due_at timestamptz
)

invoice_line_items (
  id uuid pk, invoice_id uuid not null references invoices(id) on delete cascade,
  description text not null, amount numeric(19,4) not null
)

-- payments: one payment event (one screenshot/reference/manual verification action)
payments (
  id uuid pk, organization_id uuid not null references organizations(id),
  method text not null,        -- 'cbe'|'telebirr'|'usdt_trc20'|'payoneer'
  amount numeric(19,4) not null, currency text not null,
  status text not null default 'submitted',  -- submitted|verified|rejected
  submitted_at timestamptz not null default now(),
  verified_by uuid references auth.users(id), verified_at timestamptz
)
-- Trigger: once status='verified', amount/currency/method become immutable (Invariant 4/9).
-- Corrections are new payments rows referencing the original via metadata, never an UPDATE.

-- payment_allocations: explicitly maps a (verified) payment to what it paid for.
-- This is what allows partial/split payments to be represented without ambiguity.
payment_allocations (
  id uuid pk, payment_id uuid not null references payments(id) on delete restrict,
  invoice_id uuid references invoices(id),
  milestone_id uuid references milestones(id),
  amount_allocated numeric(19,4) not null,
  created_at timestamptz not null default now()
)  -- append-only. Sum of allocations for a payment can never exceed payments.amount (CHECK via trigger)

payment_proofs (
  id uuid pk, payment_id uuid not null references payments(id) on delete cascade,
  screenshot_file_id uuid not null references files(id),
  transaction_reference text not null, amount_claimed numeric(19,4) not null,
  method text not null, transaction_datetime timestamptz not null
)

refunds (
  id uuid pk, payment_id uuid not null references payments(id),
  amount numeric(19,4) not null, reason text not null,
  approved_by uuid not null references auth.users(id),  -- NOT NULL: no automated refund path (Invariant 14)
  status text not null default 'pending', created_at timestamptz not null default now()
)

disputes (
  id uuid pk, project_id uuid not null references projects(id), milestone_id uuid references milestones(id),
  opened_by uuid not null references auth.users(id), reason text not null, description text,
  status text not null default 'open', resolution text, resolved_at timestamptz,
  created_at timestamptz not null default now()
)

change_requests (
  id uuid pk, project_id uuid not null references projects(id),
  requested_by uuid not null references auth.users(id), description text not null, reason text,
  estimated_effort text, estimated_cost numeric(19,4), timeline_impact text,
  affected_milestone_id uuid references milestones(id),
  status text not null default 'pending', decided_by uuid references auth.users(id), decided_at timestamptz,
  created_at timestamptz not null default now()
)

service_agreements (   -- build_and_manage recurring tracking
  id uuid pk, project_id uuid not null references projects(id),
  billing_cycle text not null, status text not null default 'active',
  infrastructure_ownership_model text not null,  -- 'client_owned'|'dalolx_managed' — new in v1.1, §19 of critique
  started_at timestamptz not null default now()
)
```

## 7. Milestones

```sql
milestones (
  id uuid pk, project_id uuid not null references projects(id) on delete cascade,
  title text not null, amount numeric(19,4) not null, sequence int not null,
  status text not null default 'pending',
  delivered_at timestamptz, first_review_deadline timestamptz,
  reminders_sent int not null default 0,
  client_response text default 'pending',  -- pending|approved|revision_requested|disputed
  escalation_status text,
  unique(project_id, sequence)
)
milestone_deliverables (id uuid pk, milestone_id uuid references milestones(id) on delete cascade, file_id uuid references files(id), notes text)
milestone_reviews (id uuid pk, milestone_id uuid references milestones(id) on delete cascade, reviewer_id uuid references auth.users(id), decision text not null, comment text, created_at timestamptz not null default now())
revision_requests (id uuid pk, milestone_id uuid references milestones(id) on delete cascade, requested_by uuid references auth.users(id), description text not null, status text not null default 'open', resolved_at timestamptz)
```
**CHECK constraint (deferred, at quote-acceptance time):** `sum(milestones.amount) + deposit_amount = quote_versions.total_amount` for the project's accepted quote version — enforced by a validation function called on quote acceptance, not merely trusted at insert time.

## 8. Communication

```sql
conversations (id uuid pk, project_id uuid references projects(id), type text not null) -- 'project'|'direct'
conversation_members (conversation_id uuid references conversations(id) on delete cascade, user_id uuid references auth.users(id), joined_at timestamptz not null default now(), primary key(conversation_id, user_id))

messages (
  id uuid pk default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id),
  client_message_id text not null,   -- client-generated idempotency key (Invariant 15)
  body text not null,
  edited_at timestamptz, hidden_at timestamptz,
  created_at timestamptz not null default now()
)
unique index on messages (conversation_id, sender_id, client_message_id)  -- Invariant 15 enforcement

message_edits (id uuid pk, message_id uuid references messages(id) on delete cascade, previous_body text not null, edited_at timestamptz not null default now())  -- append-only edit history
message_attachments (id uuid pk, message_id uuid references messages(id) on delete cascade, file_id uuid references files(id))
```

## 9. Files

```sql
create type file_category as enum ('temporary_working','payment_evidence','contract_legal','final_deliverable','portfolio_public','internal_operational');
create type file_lifecycle_state as enum ('active','scheduled_for_deletion','deleted');

files (
  id uuid pk, owner_id uuid not null references auth.users(id),
  project_id uuid references projects(id),
  category file_category not null,
  storage_key text not null unique,   -- R2 object key
  filename text not null, content_type text not null, size_bytes bigint not null,
  lifecycle_state file_lifecycle_state not null default 'active',
  checksum text,                      -- verified against R2 object on upload completion
  created_at timestamptz not null default now()
)
file_access (id uuid pk, file_id uuid references files(id) on delete cascade, user_id uuid references auth.users(id), granted_by uuid references auth.users(id), granted_at timestamptz not null default now())
```

## 10. Notifications

```sql
-- Business event (what happened) is separate from delivery (who was told, how) — §01 §6
notification_events (id uuid pk, type text not null, entity_type text, entity_id uuid, priority text not null, payload jsonb, created_at timestamptz not null default now())  -- append-only
notifications (id uuid pk, notification_event_id uuid references notification_events(id), user_id uuid not null references auth.users(id), title text not null, body text, link text, read_at timestamptz, created_at timestamptz not null default now())
notification_preferences (user_id uuid references auth.users(id), channel text not null, type text not null, enabled boolean not null default true, primary key(user_id, channel, type))
```

## 11. Administration

```sql
audit_logs (
  id uuid pk, actor_id uuid references auth.users(id), action text not null,
  entity_type text not null, entity_id uuid,
  result text not null, metadata jsonb,           -- minimized — Invariant 11
  previous_value jsonb, new_value jsonb,
  retention_class text not null,                  -- critical|financial|security|operational
  created_at timestamptz not null default now()
)  -- append-only, RLS denies UPDATE/DELETE for every role, including owner, at the application layer

system_settings (key text primary key, value jsonb not null, updated_by uuid references auth.users(id), updated_at timestamptz not null default now())
support_actions (id uuid pk, admin_id uuid references auth.users(id), target_user_id uuid references auth.users(id), reason text not null, started_at timestamptz not null default now(), ended_at timestamptz)
job_runs (id uuid pk, job_type text not null, status text not null, started_at timestamptz not null default now(), finished_at timestamptz, error text)  -- observability for §01 §7
```

## 12. Public content

```sql
portfolio_projects (id uuid pk, title text not null, client_type text, problem text, solution text, services text, technologies text, results text, timeline text, visibility text not null default 'public', case_study_body text)
portfolio_media (id uuid pk, portfolio_project_id uuid references portfolio_projects(id) on delete cascade, file_id uuid references files(id), caption text)
testimonials (id uuid pk, organization_id uuid references organizations(id), project_id uuid references projects(id), rating_fields jsonb, written_feedback text, visibility text not null default 'internal', client_consent_given boolean not null default false)
team_members (id uuid pk, user_id uuid references auth.users(id), public_title text, bio text, photo_file_id uuid references files(id), sort_order int not null default 0)
site_content (key text primary key, content jsonb not null, updated_by uuid references auth.users(id))
```

## 13. Key functions & triggers (behavioral contracts, not full SQL)

| Function/trigger | Behavior |
|---|---|
| `fn_verify_payment(payment_id, actor_id)` | SECURITY DEFINER. Checks actor has `payments.verify` permission, payment is `submitted`, sets `verified`/`verified_by`/`verified_at`, may trigger project state transition, writes audit event. The **only** path to `payments.status = 'verified'`. |
| `trg_lock_verified_payment` | BEFORE UPDATE on `payments`: rejects changes to `amount`/`currency`/`method` once `status = 'verified'`. |
| `trg_lock_accepted_quote_version` | BEFORE UPDATE on `quote_versions`: rejects any change once `accepted_at is not null`. |
| `trg_lock_accepted_contract_version` | BEFORE UPDATE on `contract_versions`: rejects any change once `state = 'accepted'`. |
| `fn_transition_project_status(project_id, to_status, actor_id, reason)` | Validates the transition against the allowed-transition table in `05_PROJECT_WORKFLOW_SPEC.md`, enforces Invariant 5/6 preconditions where applicable, writes `project_status_history`, updates `projects.status`. The **only** path to changing `projects.status`. |
| `fn_grant_owner(...)` | SECURITY DEFINER, callable only by the current owner's session; the sole path to changing `system_owners`. Writes a `critical` audit event (Invariant 1/12). |
| `trg_audit_log_readonly` | Denies UPDATE/DELETE on `audit_logs` for all roles at the RLS layer (Invariant 11). |
| `fn_reconcile_file_lifecycle()` | Scheduled job entry point; compares `files.lifecycle_state` against actual R2 object existence, resolves drift (Invariant 17, full detail in `07_FILE_STORAGE_SPEC.md`). |

## 14. RLS policy pattern (applied per table, not repeated per-table below)

```
SELECT: allowed if
   (actor is owner) OR
   (actor has a founder/admin-tier role with the relevant permission) OR
   (actor is a member of the owning organization/project via organization_members/project_members)
INSERT/UPDATE/DELETE: same base check, further narrowed to the specific permission key
   required for that mutation (e.g. payments.verify), AND routed through a SECURITY DEFINER
   function for anything touching Invariant 1/4/9/10/11 rather than a raw table grant.
```

Every table in §1–§12 above gets an explicit policy following this pattern; `04_AUTH_SECURITY_SPEC.md` enumerates the exact permission keys referenced.

## 15. Seed data

`roles` (six non-owner roles), `permissions` (one row per capability in the Master Spec §3.3 matrix), `role_permissions` wiring, one `organizations` row with `kind='dalolx'`, and the single bootstrap `system_owners` row for Joey — created by a migration, not application runtime code, per Invariant 1.

## 16. Migration strategy

Per `01_SYSTEM_ARCHITECTURE.md` §12: every schema change is a numbered migration file, applied directly to production via the deploy pipeline. No exceptions for "quick fixes."
