-- 02_DATABASE_SPEC.md §7. Master Spec §5.4 for the client_response vocabulary.
create table milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id) on delete cascade,
  title text not null,
  amount numeric(19,4) not null,
  sequence int not null,
  status text not null default 'pending'
    check (status in ('pending','in_progress','delivered','milestone_review','approved','revision_requested','disputed')),
  delivered_at timestamptz,
  first_review_deadline timestamptz,
  reminders_sent int not null default 0,
  client_response text not null default 'pending'
    check (client_response in ('pending','approved','revision_requested','disputed')),
  escalation_status text check (escalation_status in ('none','reminded','escalated_to_founder')),
  -- Blueprint §6/§13 finding #4: created_at/updated_at added.
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, sequence)
);

create table milestone_deliverables (
  id uuid primary key default gen_random_uuid(),
  milestone_id uuid not null references milestones(id) on delete cascade,
  file_id uuid,  -- FK added once `files` exists (0008)
  description text,
  created_at timestamptz not null default now()
);

create table milestone_reviews (
  id uuid primary key default gen_random_uuid(),
  milestone_id uuid not null references milestones(id) on delete cascade,
  reviewed_by uuid not null references auth.users(id),
  decision text not null check (decision in ('approved','revision_requested','disputed')),
  comment text,
  created_at timestamptz not null default now()
);

create table revision_requests (
  id uuid primary key default gen_random_uuid(),
  milestone_id uuid not null references milestones(id) on delete cascade,
  requested_by uuid not null references auth.users(id),
  description text not null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

-- Now that milestones exists, complete the deferred FKs from migration 0005.
alter table invoices
  add constraint invoices_milestone_id_fkey foreign key (milestone_id) references milestones(id) on delete restrict;
alter table payment_allocations
  add constraint payment_allocations_milestone_id_fkey foreign key (milestone_id) references milestones(id) on delete restrict;
alter table disputes
  add constraint disputes_milestone_id_fkey foreign key (milestone_id) references milestones(id) on delete restrict;

alter table payment_allocations
  add constraint payment_allocations_target_check
  check (
    (invoice_id is not null and milestone_id is null) or
    (invoice_id is null and milestone_id is not null) or
    (invoice_id is not null and milestone_id is not null)
  );
