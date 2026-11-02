-- ============================================================================
-- Phase 13 / Phase 7 — support requests: a client sends one request, the team replies once, the client sees the status.
--
-- Owner decision 1: a simple request form, NOT a chat thread. A request holds one client message (`body`) and at most one team
-- answer (`response`, which is visible to the client). A client who needs to add something opens a follow-up request that points at
-- the earlier one (`follows_request_id`). `support_actions` (the impersonation audit table) is not used or touched.
--
--   * reads (RLS): the client organization's members read their organization's requests; the team reads all;
--   * writes: ONLY through the definer functions below (service_role) — no direct INSERT/UPDATE/DELETE for anyone but the server;
--   * who handles requests: a team member holding `manage_projects` (admin, project manager, founder) or a founder/owner.
--     (No support permission exists; `manage_projects` is the existing day-to-day project permission.)
-- No money is involved (Invariant 14).
-- ============================================================================

create table support_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  project_id uuid references projects(id) on delete set null,
  created_by uuid not null references auth.users(id),
  category text not null check (category in ('project', 'payment', 'account', 'technical', 'other')),
  subject text not null check (char_length(btrim(subject)) between 3 and 120),
  body text not null check (char_length(btrim(body)) between 10 and 2000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  assigned_to uuid references auth.users(id),
  response text check (response is null or char_length(btrim(response)) between 1 and 2000),
  responded_at timestamptz,
  follows_request_id uuid references support_requests(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index support_requests_org_created on support_requests (organization_id, created_at desc);
create index support_requests_status_created on support_requests (status, created_at);
create index support_requests_creator_created on support_requests (created_by, created_at desc);

alter table support_requests enable row level security;
alter table support_requests force row level security;
create policy support_requests_team_read on support_requests for select using (fn_is_team());
create policy support_requests_org_read on support_requests for select using (fn_is_org_member(organization_id));
revoke insert, update, delete on support_requests from authenticated, anon;

insert into system_settings (key, value, is_sensitive)
values ('rate_limit.support_requests_per_day_per_user', '5', false)
on conflict (key) do nothing;

-- ---------- submit (a member of the client organization) ----------
create or replace function fn_submit_support_request(
  p_actor uuid, p_category text, p_subject text, p_body text, p_project_id uuid, p_follows_request_id uuid
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_org uuid;
  v_orgs uuid[];
  v_id uuid;
begin
  if p_category is null or p_category not in ('project', 'payment', 'account', 'technical', 'other') then
    raise exception 'invalid category' using errcode = '22023';
  end if;
  if p_subject is null or char_length(btrim(p_subject)) not between 3 and 120 then
    raise exception 'subject must be 3-120 characters' using errcode = '22023';
  end if;
  if p_body is null or char_length(btrim(p_body)) not between 10 and 2000 then
    raise exception 'message must be 10-2000 characters' using errcode = '22023';
  end if;

  if p_project_id is not null then
    select organization_id into v_org from projects where id = p_project_id;
    if v_org is null then
      raise exception 'project not found' using errcode = 'P0002';
    end if;
    if not exists (select 1 from organization_members m where m.organization_id = v_org and m.user_id = p_actor) then
      raise exception 'that project does not belong to your organization' using errcode = '42501';
    end if;
  else
    select array_agg(m.organization_id) into v_orgs from organization_members m where m.user_id = p_actor;
    if v_orgs is null then
      raise exception 'only a member of a client organization may send a support request' using errcode = '42501';
    end if;
    if array_length(v_orgs, 1) > 1 then
      raise exception 'choose the project this is about' using errcode = '22023';
    end if;
    v_org := v_orgs[1];
  end if;

  if p_follows_request_id is not null and not exists (select 1 from support_requests r where r.id = p_follows_request_id and r.organization_id = v_org) then
    raise exception 'the earlier request was not found' using errcode = '22023';
  end if;

  insert into support_requests (organization_id, project_id, created_by, category, subject, body, follows_request_id)
  values (v_org, p_project_id, p_actor, p_category, btrim(p_subject), btrim(p_body), p_follows_request_id)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------- handle (team: status / assignee / the one response) ----------
-- Returns what changed so the route knows whom to notify and what to audit.
create or replace function fn_update_support_request(
  p_actor uuid, p_id uuid, p_status text, p_response text, p_assigned_to uuid, p_set_assignee boolean
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r support_requests%rowtype;
  v_status text;
  v_response text;
  v_status_changed boolean := false;
  v_response_changed boolean := false;
  v_assignee_changed boolean := false;
begin
  if not (fn_has_permission('manage_projects', p_actor) or fn_is_founder_or_owner(p_actor)) then
    raise exception 'only the team may handle support requests' using errcode = '42501';
  end if;
  if p_status is null and p_response is null and not coalesce(p_set_assignee, false) then
    raise exception 'nothing to update' using errcode = '22023';
  end if;
  if p_status is not null and p_status not in ('open', 'in_progress', 'resolved', 'closed') then
    raise exception 'invalid status' using errcode = '22023';
  end if;
  v_response := nullif(btrim(coalesce(p_response, '')), '');
  if p_response is not null and (v_response is null or char_length(v_response) > 2000) then
    raise exception 'the response must be 1-2000 characters' using errcode = '22023';
  end if;
  if coalesce(p_set_assignee, false) and p_assigned_to is not null then
    if not (fn_is_team(p_assigned_to) or fn_is_founder_or_owner(p_assigned_to))
       or exists (select 1 from profiles p where p.id = p_assigned_to and (p.suspended_at is not null or p.anonymized_at is not null)) then
      raise exception 'requests can only be assigned to an active team member' using errcode = '22023';
    end if;
  end if;

  select * into r from support_requests where id = p_id for update;
  if not found then
    raise exception 'support request not found' using errcode = 'P0002';
  end if;
  if r.status = 'closed' then
    raise exception 'this request is closed' using errcode = '55000';
  end if;

  v_status := coalesce(p_status, r.status);
  v_status_changed := v_status <> r.status;
  v_response_changed := v_response is not null and v_response is distinct from r.response;
  v_assignee_changed := coalesce(p_set_assignee, false) and p_assigned_to is distinct from r.assigned_to;

  if not (v_status_changed or v_response_changed or v_assignee_changed) then
    return jsonb_build_object('changed', false, 'status', r.status, 'organization_id', r.organization_id);
  end if;

  update support_requests set
    status = v_status,
    response = case when v_response_changed then v_response else response end,
    responded_at = case when v_response_changed then now() else responded_at end,
    assigned_to = case when v_assignee_changed then p_assigned_to else assigned_to end,
    resolved_at = case when v_status in ('resolved', 'closed') then coalesce(resolved_at, now()) else null end,
    updated_at = now()
  where id = p_id;

  return jsonb_build_object('changed', true, 'status', v_status, 'status_changed', v_status_changed,
    'response_changed', v_response_changed, 'assignee_changed', v_assignee_changed, 'organization_id', r.organization_id);
end;
$$;

revoke execute on function fn_submit_support_request(uuid, text, text, text, uuid, uuid) from public, anon, authenticated;
revoke execute on function fn_update_support_request(uuid, uuid, text, text, uuid, boolean) from public, anon, authenticated;
grant execute on function fn_submit_support_request(uuid, text, text, text, uuid, uuid) to service_role;
grant execute on function fn_update_support_request(uuid, uuid, text, text, uuid, boolean) to service_role;
