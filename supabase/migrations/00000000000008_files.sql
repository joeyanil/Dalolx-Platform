-- 02_DATABASE_SPEC.md §9. 07_FILE_STORAGE_SPEC.md for the full lifecycle.
-- Invariant 8: storage_key must never be guessable; the DB row + file_access grant
-- is the only path to a presigned URL, never a bare public path.
create type file_category as enum (
  'contract_legal','payment_evidence','milestone_deliverable',
  'final_deliverable','message_attachment','portfolio_public'
);

create type file_lifecycle_state as enum ('pending','active','deleted');

create table files (
  id uuid primary key default gen_random_uuid(),
  storage_key text not null unique,   -- opaque R2 object key, never derived from user input
  category file_category not null,
  lifecycle_state file_lifecycle_state not null default 'pending',
  organization_id uuid references organizations(id) on delete restrict,
  project_id uuid references projects(id) on delete set null,
  uploaded_by uuid not null references auth.users(id),
  size_bytes bigint,
  mime_type text,
  checksum text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- 'pending' -> 'active' transition happens ONLY inside the /files/:id/complete
-- handler, after the Worker independently verifies the R2 object exists and its
-- checksum matches (07 §1) — never client-asserted.

create table file_access (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references files(id) on delete cascade,
  grantee_user_id uuid references auth.users(id),
  grantee_organization_id uuid references organizations(id),
  granted_by uuid not null references auth.users(id),
  granted_at timestamptz not null default now(),
  constraint file_access_has_one_grantee check (
    (grantee_user_id is not null) <> (grantee_organization_id is not null)
  )
);

-- Complete the FKs deferred from earlier migrations now that `files` exists.
alter table contract_versions
  add constraint contract_versions_document_file_id_fkey foreign key (document_file_id) references files(id) on delete restrict;
alter table payment_proofs
  add constraint payment_proofs_file_id_fkey foreign key (file_id) references files(id) on delete restrict;
alter table milestone_deliverables
  add constraint milestone_deliverables_file_id_fkey foreign key (file_id) references files(id) on delete restrict;
alter table message_attachments
  add constraint message_attachments_file_id_fkey foreign key (file_id) references files(id) on delete restrict;
