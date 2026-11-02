-- 02_DATABASE_SPEC.md §2. Corrected v1.1 tenant boundary (Invariant 3) — replaces
-- a naive one-user-per-client model so a client company can have several logged-in staff.
create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('dalolx', 'client')),
  country text,
  preferred_currency text,
  preferred_language text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  org_role text not null check (org_role in ('org_admin', 'project_contact', 'billing_contact', 'technical_contact')),
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);
-- Blueprint §13 finding #5 [NEEDS DECISION]: org_role values are defined here but
-- their differentiated RLS treatment is not yet specified — today, RLS in 0013
-- grants access at the organization level regardless of org_role.
