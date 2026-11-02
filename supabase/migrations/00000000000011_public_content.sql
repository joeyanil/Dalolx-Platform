-- 02_DATABASE_SPEC.md §12. 10_PUBLIC_SITE_SEO_PORTFOLIO.md.
create table portfolio_projects (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text unique not null,
  summary text,
  description text,
  visibility text not null default 'private' check (visibility in ('public','private')),
  source_project_id uuid references projects(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table portfolio_media (
  id uuid primary key default gen_random_uuid(),
  portfolio_project_id uuid not null references portfolio_projects(id) on delete cascade,
  file_id uuid references files(id) on delete restrict,
  sort_order int not null default 0
);

create table testimonials (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references organizations(id) on delete set null,
  project_id uuid references projects(id) on delete set null,
  quote text not null,
  author_name text not null,
  author_title text,
  client_consent_given boolean not null default false,
  visibility text not null default 'private' check (visibility in ('public','private')),
  created_at timestamptz not null default now()
);
-- publish endpoint (03 §11) rejects with 422 unless client_consent_given = true.

create table team_members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id),
  name text not null,
  title text,
  bio text,
  photo_file_id uuid references files(id),
  sort_order int not null default 0,
  is_public boolean not null default true
);

-- Versioned legal/marketing copy, including [PENDING - LEGAL] placeholder ToS/Privacy
-- text (Master Spec §24) — versioning matters because acceptance must reference an
-- exact version, not "whatever the page currently says."
create table site_content (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  version int not null default 1,
  content text not null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (key, version)
);
