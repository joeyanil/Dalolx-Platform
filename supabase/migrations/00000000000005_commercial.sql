-- 02_DATABASE_SPEC.md §6. Invariants 9/10 (financial/contract immutability) are
-- enforced by triggers in migration 0012 — this file is shape + CHECK constraints only.
-- Blueprint §6/§13 finding #3: text-status columns get an explicit CHECK here
-- (spec's stated convention says "enum type"; only 4 columns platform-wide actually
-- are one — see blueprint NEEDS DECISION — this migration takes the CHECK-constraint
-- resolution so every controlled value is still DB-enforced without enum-alter pain).

create table quotes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  status text not null default 'draft'
    check (status in ('draft','sent','accepted','rejected','expired','superseded')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table quote_versions (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references quotes(id) on delete cascade,
  version_number int not null,
  deposit_percent numeric(5,2) not null default 50.00,
  subtotal numeric(19,4) not null,
  total numeric(19,4) not null,
  currency text not null,
  created_by uuid not null references auth.users(id),
  sent_at timestamptz,
  accepted_at timestamptz,
  rejected_at timestamptz,
  created_at timestamptz not null default now(),
  unique (quote_id, version_number)
);
-- Immutable once accepted_at is set — enforced by trg_lock_accepted_quote_version (0012).

create table quote_items (
  id uuid primary key default gen_random_uuid(),
  quote_version_id uuid not null references quote_versions(id) on delete cascade,
  description text not null,
  amount numeric(19,4) not null,
  sort_order int not null default 0
);
-- Invariant-9-adjacent: sum(quote_items.amount) for a version must equal that
-- version's subtotal — checked in src/domain/quotes/reconciliation.ts at write time
-- (kept out of a DB CHECK because it spans a parent/child aggregate, not one row).

create table contracts (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  status text not null default 'draft'
    check (status in ('draft','sent','accepted','superseded')),
  -- Blueprint §6/§13 finding #4: created_at/updated_at added — omitted in the
  -- source spec snippet despite the stated global convention.
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table contract_versions (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references contracts(id) on delete cascade,
  version_number int not null,
  document_file_id uuid,  -- FK added once `files` exists (migration 0008); see 0012 for the deferred FK
  document_hash text not null,
  state text not null default 'draft' check (state in ('draft','sent','accepted')),
  sent_at timestamptz,
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (contract_id, version_number)
);
-- Immutable once state='accepted' — trg_lock_accepted_contract_version (0012).
-- Accept endpoint must match BOTH version_number and document_hash (Invariant 10
-- stale-view protection) — enforced in application code, not DB, since it's a
-- request-vs-row comparison rather than a row-level constraint.

create table invoices (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  milestone_id uuid,  -- FK added in migration 0006 once milestones exists
  amount numeric(19,4) not null,
  currency text not null,
  status text not null default 'issued'
    check (status in ('issued','partially_paid','paid','void')),
  issued_at timestamptz not null default now(),
  due_at timestamptz,
  -- Blueprint §6/§13 finding #4: created_at/updated_at added.
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table invoice_line_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoices(id) on delete cascade,
  description text not null,
  amount numeric(19,4) not null
);

-- Payments are scoped to an ORGANIZATION, not a project or invoice directly
-- (blueprint §13 finding #7) — a client can send one payment covering several
-- invoices; the split is recorded in payment_allocations below. Do not add a
-- project_id/invoice_id FK here even though most other tables have one.
create table payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  amount numeric(19,4) not null,
  currency text not null,
  method text not null check (method in ('bank_transfer','mobile_money','other')),
  status text not null default 'submitted'
    check (status in ('submitted','verified','rejected')),
  submitted_by uuid not null references auth.users(id),
  submitted_at timestamptz not null default now(),
  verified_at timestamptz,
  verified_by uuid references auth.users(id),
  rejected_reason text,
  created_at timestamptz not null default now()
);
-- Immutable once status='verified' — trg_lock_verified_payment (0012). The ONLY
-- write path to 'verified' is fn_verify_payment (0012) — Invariant 4.

-- Append-only (02 §0 convention) — corrections are new rows, never edits.
create table payment_allocations (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references payments(id) on delete restrict,
  invoice_id uuid references invoices(id) on delete restrict,
  milestone_id uuid,  -- FK added in migration 0006
  amount numeric(19,4) not null check (amount > 0),
  created_at timestamptz not null default now()
);

create table payment_proofs (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references payments(id) on delete cascade,
  file_id uuid,  -- FK added once `files` exists (0008)
  uploaded_at timestamptz not null default now()
);

-- Invariant 14: refunds are never automatic. approved_by is NOT NULL — there is
-- no row shape that represents an "auto" refund.
create table refunds (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references payments(id) on delete restrict,
  amount numeric(19,4) not null check (amount > 0),
  reason text not null,
  approved_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table disputes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  milestone_id uuid,  -- FK added in migration 0006
  opened_by uuid not null references auth.users(id),
  reason text not null,
  description text,
  status text not null default 'open' check (status in ('open','resolved')),
  resolution text,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create table change_requests (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  requested_by uuid not null references auth.users(id),
  description text not null,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected')),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
-- Invariant 13: approval adjusts quote/milestone amounts via the same reconciliation
-- path as quote authoring — never a direct UPDATE of milestones.amount.

create table service_agreements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  infrastructure_ownership_model text
    check (infrastructure_ownership_model in ('client_owned','dalolx_managed','hybrid')),
  terms jsonb,
  created_at timestamptz not null default now()
);
