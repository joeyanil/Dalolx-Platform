-- LOCAL VERIFICATION ONLY — never part of supabase/migrations/.
-- A real Supabase project already provisions `auth.users` and `auth.uid()`.
-- This stub exists purely so migrations can be verified against a plain
-- Postgres instance in a sandbox with no Supabase CLI/Docker available.
create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  created_at timestamptz not null default now()
);

-- Mimics Supabase's auth.uid(): reads the acting user from a session-local
-- setting so tests can `SET LOCAL app.current_user_id = '<uuid>'` to simulate
-- "acting as" a given user, per 12_TESTING_ACCEPTANCE_SPEC.md §3's RLS-testing method.
create or replace function auth.uid() returns uuid
  language sql stable
  as $$ select nullif(current_setting('app.current_user_id', true), '')::uuid $$;

-- Supabase's three real Postgres roles, approximated for local verification.
-- Migrations reference these names directly (`authenticated`, `anon`) — this
-- stub creates them so the actual production migration files can be tested
-- as-is, rather than testing against a differently-named local role that
-- would leave the real migration behavior unverified.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    -- Real Supabase grants service_role RLS-bypass, not full superuser —
    -- BYPASSRLS is the precise mechanism, so that's what's approximated here
    -- rather than the broader (and therefore less accurate) superuser
    -- attribute, which would also silently bypass column-privilege checks in
    -- a way real service_role does not.
    create role service_role nologin bypassrls;
  end if;
end $$;

grant usage on schema public to anon, authenticated, service_role;
-- Mirrors Supabase's actual default posture: anon/authenticated get broad
-- table-level grants and rely entirely on RLS (plus, as of the remediation
-- migrations, column-level grants for the specific columns this schema
-- protects) to restrict access — not a stub-only simplification, this is
-- genuinely how a fresh Supabase project's default privileges work.
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant all on all tables in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated;
alter default privileges in schema public grant all on tables to service_role;

-- Phase 10: minimal copies of GoTrue's session tables (same shape/cascade as the real auth schema),
-- so fn_revoke_user_sessions (migration 0041) can be exercised against a plain Postgres.
create table if not exists auth.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  not_after timestamptz
);
create table if not exists auth.refresh_tokens (
  id bigserial primary key,
  token varchar(255),
  user_id varchar(255),
  revoked boolean,
  session_id uuid references auth.sessions(id) on delete cascade
);
