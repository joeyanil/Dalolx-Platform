-- ============================================================================
-- Phase 13 / Phase 6 — what a client may see of their project's history, and who works on it.
--
-- Found while reading: `project_status_history_read` let ANY member of the client's organization read the raw table, so a client could
-- already pull `actor_id` and the internal `reason` of every transition straight from the API (GET /api/projects/:id even returned
-- `reason`). Owner decision 8: timeline events are anonymous ("Dalolx team") and the client never sees who did something or the internal reason.
--
--   * the raw table is now readable by the team only (policy replaced);
--   * fn_project_timeline(actor, project)  -> only `to_status` and `created_at`; for a member of the project's organization or the team;
--   * fn_project_team(actor, project)      -> only display name, role label and public job title of the people ASSIGNED to the project;
--                                             for a member of the project's organization only. Never email, phone, ids or permissions.
-- Both are read-only, service_role only (like every other definer function, so test 23's rule — no definer function reachable by
-- anon/authenticated — keeps holding); the page passes the signed-in user's id, never an id from the request.
-- ============================================================================

drop policy project_status_history_read on project_status_history;
create policy project_status_history_team_read on project_status_history for select using (fn_is_team());

create or replace function fn_project_timeline(p_actor uuid, p_project_id uuid)
returns table (to_status project_status, created_at timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from projects where id = p_project_id;
  if v_org is null then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if not (fn_is_team(p_actor) or exists (select 1 from organization_members m where m.organization_id = v_org and m.user_id = p_actor)) then
    raise exception 'you do not have access to this project' using errcode = '42501';
  end if;
  return query
    select h.to_status, h.created_at from project_status_history h where h.project_id = p_project_id order by h.created_at, h.id;
end;
$$;

create or replace function fn_project_team(p_actor uuid, p_project_id uuid)
returns table (display_name text, role_label text, job_title text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from projects where id = p_project_id;
  if v_org is null then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from organization_members m where m.organization_id = v_org and m.user_id = p_actor) then
    raise exception 'you do not have access to this project' using errcode = '42501';
  end if;
  return query
    select coalesce(nullif(btrim(p.display_name), ''), p.full_name),
           coalesce((select r.label from user_roles ur join roles r on r.id = ur.role_id
                      where ur.user_id = pm.user_id and r.key <> 'client' order by r.key limit 1), 'Team member'),
           (select nullif(btrim(tm.title), '') from team_members tm where tm.user_id = pm.user_id and tm.is_public order by tm.sort_order limit 1)
      from project_members pm
      join profiles p on p.id = pm.user_id
     where pm.project_id = p_project_id
       and p.suspended_at is null
       and p.anonymized_at is null
     order by (pm.role_on_project = 'lead') desc, 1;
end;
$$;

revoke execute on function fn_project_timeline(uuid, uuid) from public, anon, authenticated;
revoke execute on function fn_project_team(uuid, uuid) from public, anon, authenticated;
grant execute on function fn_project_timeline(uuid, uuid) to service_role;
grant execute on function fn_project_team(uuid, uuid) to service_role;
