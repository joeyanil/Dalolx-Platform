-- 02_DATABASE_SPEC.md §3-4.
create table client_profiles (
  organization_id uuid primary key references organizations(id) on delete cascade,
  billing_details jsonb
);

create table client_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  user_id uuid references auth.users(id),
  name text not null,
  role text,
  email text not null,
  phone text,
  created_at timestamptz not null default now()
);

create type service_status as enum ('available', 'company_capability', 'coming_soon');

create table service_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  description text,
  sort_order int not null default 0
);

create table services (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references service_categories(id) on delete restrict,
  name text not null,
  slug text unique not null,
  description text,
  status service_status not null default 'coming_soon'
);

create table technologies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  icon_url text
);

create table service_technologies (
  service_id uuid not null references services(id) on delete cascade,
  technology_id uuid not null references technologies(id) on delete cascade,
  primary key (service_id, technology_id)
);
