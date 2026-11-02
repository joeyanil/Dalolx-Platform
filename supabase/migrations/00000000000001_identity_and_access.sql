-- 02_DATABASE_SPEC.md §0-1. Conventions: snake_case, plural tables, uuid PKs,
-- explicit FKs with ON DELETE stated, numeric(19,4) for money, no float ever.
create extension if not exists pgcrypto;

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  display_name text,
  avatar_url text,
  phone text,
  locale text not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Sole authoritative owner record (Invariant 1). Exactly one row in MVP.
create table system_owners (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete restrict,
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id),   -- null only for the initial bootstrap row
  bootstrap boolean not null default false      -- true only for the very first row (migration-created)
);

create table roles (
  id uuid primary key default gen_random_uuid(),
  key text unique not null,
  label text not null
);
-- NOTE: 'owner' is intentionally NOT a roles row — owner authority lives only in
-- system_owners (Invariant 1). See blueprint §13 finding #14 for why this note exists.

create table permissions (
  id uuid primary key default gen_random_uuid(),
  key text unique not null,
  description text
);

create table role_permissions (
  role_id uuid not null references roles(id) on delete cascade,
  permission_id uuid not null references permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);

create table user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id uuid not null references roles(id) on delete restrict,
  invited_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),
  granted_at timestamptz not null default now(),
  unique (user_id, role_id)
);
-- Invariant 2: founder-tier grants require approved_by. Enforced by trigger in
-- migration 0012 (needs the `roles` seed data from 0014 to know which role_id is
-- 'founder', so the check is a trigger, not a static CHECK constraint).

create table security_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id),
  event_type text not null,
  ip inet,
  user_agent text,
  metadata jsonb,
  created_at timestamptz not null default now()
);
