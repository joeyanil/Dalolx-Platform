-- 0066: the owner must be able to SEE the business.
--
-- Row level security decides who may read projects, organizations, payments, quotes and so on through fn_is_team(), which looks only at
-- user_roles. Granting ownership (fn_grant_owner) wrote only to system_owners, so an owner who had no team role saw EVERY page empty:
-- "Client organizations 0", "Projects 0", an empty requests queue, even while clients had submitted work.
-- The `founder` role already exists for exactly this purpose. From now on granting ownership also grants it, and existing owners are back-filled.

create or replace function public.fn_grant_owner(p_new_owner_user_id uuid, p_granted_by uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_current_owner uuid;
  v_row_count int;
begin
  select count(*) into v_row_count from system_owners;

  if v_row_count = 0 then
    -- Bootstrap path: only usable once, only by a migration/seed context, never by application code post-launch.
    insert into system_owners (user_id, granted_by, bootstrap) values (p_new_owner_user_id, null, true);
  else
    select user_id into v_current_owner from system_owners order by granted_at desc limit 1;

    if p_granted_by is distinct from v_current_owner then
      raise exception 'only the current owner (%) may transfer ownership', v_current_owner
        using errcode = '42501';
    end if;

    insert into system_owners (user_id, granted_by, bootstrap) values (p_new_owner_user_id, p_granted_by, false);
    -- Prior row is retained (append-only history of who has held ownership); "current owner" is always the most recent granted_at.
  end if;

  -- An owner needs the founder team role to read the business data that RLS scopes to team members.
  -- Invariant 2 (trg_fn_founder_approval_required) demands that the CURRENT owner approves any founder-tier grant. The row inserted above
  -- makes the new owner the current owner, so the owner approves their own founder role, which is exactly what the rule allows.
  insert into user_roles (user_id, role_id, approved_by)
  select p_new_owner_user_id, r.id, p_new_owner_user_id from roles r where r.key = 'founder'
  on conflict (user_id, role_id) do nothing;
end;
$function$;

-- Back-fill the CURRENT owner only (earlier holders of a transferred ownership must not silently keep founder access).
insert into user_roles (user_id, role_id, approved_by)
select so.user_id, r.id, so.user_id
from (select user_id from system_owners order by granted_at desc limit 1) so
join roles r on r.key = 'founder'
join profiles p on p.id = so.user_id
on conflict (user_id, role_id) do nothing;
