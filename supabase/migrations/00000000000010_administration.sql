-- 02_DATABASE_SPEC.md §11. Invariants 11/12/18/19/20.
-- audit_logs: append-only, no UPDATE/DELETE grant for ANY role, owner included
-- (Invariant 11) — enforced by trg_audit_log_readonly in migration 0012 AND by
-- simply never granting UPDATE/DELETE in the RLS policies in migration 0013.
create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id),
  action text not null,          -- e.g. 'ADMIN_APPROVED_PAYMENT', 'AUDIT_LOG_ACCESSED'
  entity_type text not null,
  entity_id uuid,
  metadata jsonb,                -- minimized per Invariant 11 — action + entity ref, never a duplicated record
  created_at timestamptz not null default now()
);

create table system_settings (
  key text primary key,
  value jsonb not null,
  is_sensitive boolean not null default false,  -- true = owner-only write (04 §... , blueprint §7 NEEDS DECISION resolved)
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

-- Schema for the support/impersonation FEATURE exists (spec §11 defines the table),
-- even though the UI/workflow around it is [ROADMAP] and must not be built in MVP
-- phases (blueprint §3 "work that must not begin early").
create table support_actions (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id),
  target_user_id uuid not null references auth.users(id),
  action_type text not null,
  reason text not null,
  created_at timestamptz not null default now()
);

create table job_runs (
  id uuid primary key default gen_random_uuid(),
  job_type text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','succeeded','failed')),
  error text,
  created_at timestamptz not null default now()
);
