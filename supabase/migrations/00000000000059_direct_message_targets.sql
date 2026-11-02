-- ============================================================================
-- Phase 13 / Phase 5 — "who can I message?" (the picker behind the New message button).
--
-- POST /api/conversations/direct has always enforced the real rule inside fn_start_direct_conversation (0025):
--   a client and a team member who is assigned to that client's project (project_members). Not team-to-team, not client-to-client.
-- Nothing listed the people that rule allows, so no screen could start a one-to-one thread. This function lists exactly them —
-- and nobody else — so the picker is never a user directory:
--   * candidates come from the shared project (project_members x the project's organization members);
--   * every candidate is then re-checked with the SAME predicate the route uses (fn_is_project_team_counterpart, both directions),
--     so the list and the route cannot drift apart;
--   * blocked people (either direction), the actor, suspended accounts and deleted accounts are left out.
-- Read-only. service_role only; the page calls it with the signed-in user's id, never an id from the request.
-- ============================================================================

create or replace function fn_list_direct_message_targets(p_actor uuid)
returns table (user_id uuid, name text, role_label text, projects text[])
language sql stable security definer set search_path = public, pg_temp as $$
  with candidates as (
    -- the actor is a client: the team assigned to their organization's projects
    select pm.user_id as other_id, pr.title as project_title
      from organization_members om
      join projects pr on pr.organization_id = om.organization_id
      join project_members pm on pm.project_id = pr.id
     where om.user_id = p_actor
    union
    -- the actor is a team member: the users of the client organizations whose projects they are assigned to
    select om.user_id, pr.title
      from project_members pm
      join projects pr on pr.id = pm.project_id
      join organization_members om on om.organization_id = pr.organization_id
     where pm.user_id = p_actor
  )
  select c.other_id,
         coalesce(nullif(btrim(p.display_name), ''), p.full_name),
         coalesce((select r.label from user_roles ur join roles r on r.id = ur.role_id
                    where ur.user_id = c.other_id and r.key <> 'client' order by r.key limit 1), 'Client'),
         array_agg(distinct c.project_title order by c.project_title)
    from candidates c
    join profiles p on p.id = c.other_id
   where c.other_id <> p_actor
     and p.suspended_at is null
     and p.anonymized_at is null
     and not fn_is_blocked(p_actor, c.other_id)
     and (fn_is_project_team_counterpart(p_actor, c.other_id) or fn_is_project_team_counterpart(c.other_id, p_actor))
   group by c.other_id, p.display_name, p.full_name
   order by 2, 1;
$$;

revoke execute on function fn_list_direct_message_targets(uuid) from public, anon, authenticated;
grant execute on function fn_list_direct_message_targets(uuid) to service_role;
