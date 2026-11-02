-- Prepares an EMPTY plain-Postgres database so a backup can be restored into it for verification
-- (CI's every-run restore test, and local drills). NOT for a real Supabase project, which already has all of this.
--
-- Provides only what the restored schema refers to: the three Supabase roles (GRANTs and RLS policies name
-- them) and auth.uid() (policies call it). auth.users / auth.identities are NOT created here: they come
-- from the auth archive itself, so the public tables' foreign keys to auth.users have real rows to point at.
create schema if not exists auth;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

grant usage on schema public to anon, authenticated, service_role;

create or replace function auth.uid() returns uuid
  language sql stable
  as $$ select nullif(current_setting('app.current_user_id', true), '')::uuid $$;
