-- 02_DATABASE_SPEC.md §5. 05_PROJECT_WORKFLOW_SPEC.md §1-2 for the transition table.
create type project_status as enum (
  'submitted','under_review','consultation','quote_sent','awaiting_approval','approved',
  'deposit_pending','in_progress','milestone_review','revision_requested','milestone_approved',
  'on_hold','disputed','completed','closed','cancelled'
);

create table projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete restrict,
  title text not null,
  description text,
  status project_status not null default 'submitted',
  commercial_model text not null check (commercial_model in ('fixed_project','custom_quote','hourly_consulting','retainer')),
  delivery_model text not null check (delivery_model in ('build_and_handoff','build_and_manage','hybrid')),
  resume_state project_status,
  waiting_on text check (waiting_on in ('client','team','payment','external_dependency')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint resume_state_only_when_paused check (
    (status in ('on_hold','disputed')) or (resume_state is null and waiting_on is null)
  )
);

create table project_members (
  project_id uuid not null references projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete restrict,
  role_on_project text not null check (role_on_project in ('lead','contributor')),
  assigned_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

create table project_requirements (
  project_id uuid primary key references projects(id) on delete cascade,
  business_goal text,
  required_features text,
  preferred_technology text,
  estimated_budget numeric(19,4),
  estimated_budget_currency text,
  expected_timeline text,
  attachments jsonb
);

-- Append-only. No updated_at — an append-only row is never edited (02 §0 convention).
create table project_status_history (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  from_status project_status,
  to_status project_status not null,
  actor_id uuid references auth.users(id),
  reason text,
  metadata jsonb,
  created_at timestamptz not null default now()
);

create table project_tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  title text not null,
  assignee_id uuid references auth.users(id),
  status text not null default 'todo',
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
