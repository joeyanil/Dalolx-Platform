-- Every account gets a profile row automatically.
--
-- WHY: the foreign keys below require user_roles / project_members users to have a profile (so PostgREST can embed profiles(...)).
-- Until now the profile row was written by the register API route only; when that write failed (it did, in production, because of
-- the missing table privileges fixed in 0063) the account existed WITHOUT a profile and every page that needs one crashed.
-- A trigger makes that impossible: the profile exists the instant the account does, whichever code path created the account
-- (self-registration, team invitation, admin tooling, tests). The register route then simply upserts the person's typed name over it.
create or replace function public.fn_create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), nullif(split_part(coalesce(new.email, ''), '@', 1), ''), 'New user'))
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke execute on function public.fn_create_profile_for_new_user() from public, anon, authenticated;

drop trigger if exists trg_create_profile_for_new_user on auth.users;
create trigger trg_create_profile_for_new_user after insert on auth.users
  for each row execute function public.fn_create_profile_for_new_user();

-- Back-fill any existing account that has no profile (idempotent).
insert into public.profiles (id, full_name)
select u.id, coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), nullif(split_part(coalesce(u.email, ''), '@', 1), ''), 'New user')
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

-- 0064: let the app read a person's name together with their roles / project membership in ONE query.
--
-- Several screens (team list, owner roles, task and project assignee pickers, project members, ownership hand-over) ask for
--   user_roles(... profiles(full_name, display_name))   and   project_members(... profiles(...))
-- but those tables only pointed at auth.users, never at profiles, so PostgREST answered "no relationship found" and the pages
-- either crashed ("Could not load the team") or silently showed empty pickers. A second foreign key to profiles(id) gives
-- PostgREST the relationship it needs. profiles.id is the primary key and equals auth.users.id.
--
-- NOT VALID: the constraint is enforced for every NEW row but existing rows are not re-checked, so this cannot fail on a database
-- that already has data. PostgREST uses the relationship either way. (VALIDATE CONSTRAINT can be run later if desired.)
alter table public.user_roles
  add constraint user_roles_user_id_profiles_fkey foreign key (user_id) references public.profiles(id) on delete cascade not valid;
alter table public.project_members
  add constraint project_members_user_id_profiles_fkey foreign key (user_id) references public.profiles(id) on delete restrict not valid;

notify pgrst, 'reload schema';
