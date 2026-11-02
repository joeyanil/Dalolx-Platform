-- ============================================================================
-- Phase 13 / Phase 3 — internal task board.
--
-- `project_tasks` (0004) existed with a team-wide ALL policy and nothing in the app could create or change a row, and nothing in the
-- database limited `status`, the assignee or the title. This migration:
--   * CHECKs: status in (todo, in_progress, done); title 2-140 after trimming; due date not before 2020-01-01 (NOT VALID for old rows);
--   * an `updated_at` trigger (the column existed but nothing kept it current);
--   * an assignee trigger: an assignee must be a team member (fn_is_team) — also for direct writes by the service role;
--   * definer functions (service_role only, 0053 pattern):
--       fn_create_task / fn_update_task / fn_delete_task   need manage_projects (founders/owner always pass);
--       fn_set_task_status                                  the ASSIGNEE of the task, or manage_projects;
--   * direct DML removed from `authenticated`/`anon`: the old team-wide write policy is dropped; the team keeps SELECT only.
--     Clients never see tasks (no client policy exists, and no client page queries the table).
-- A task moving to `done` records no money and no project transition (Invariant 14 untouched).
-- ============================================================================

alter table project_tasks add constraint project_tasks_status_check check (status in ('todo', 'in_progress', 'done')) not valid;
alter table project_tasks add constraint project_tasks_title_length check (char_length(btrim(title)) between 2 and 140) not valid;
alter table project_tasks add constraint project_tasks_due_date_sane check (due_date is null or due_date >= date '2020-01-01') not valid;
create index project_tasks_project on project_tasks (project_id);
create index project_tasks_assignee_status on project_tasks (assignee_id, status);

-- Keeps updated_at current on every change and refuses a non-team assignee, whoever writes (including the service role).
create or replace function fn_project_tasks_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.assignee_id is not null and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id)
     and not fn_is_team(new.assignee_id) then
    raise exception 'a task can only be assigned to a team member' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return new;
end;
$$;
create trigger project_tasks_guard before insert or update on project_tasks
  for each row execute function fn_project_tasks_guard();

-- ---------- reads: team only; writes are no longer a policy at all ----------
drop policy project_tasks_team_only on project_tasks;
create policy project_tasks_team_read on project_tasks for select using (fn_is_team());
revoke insert, update, delete on project_tasks from authenticated, anon;

-- ---------- create ----------
create or replace function fn_create_task(p_actor uuid, p_project_id uuid, p_title text, p_assignee uuid, p_due date) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id uuid;
begin
  if not (fn_has_permission('manage_projects', p_actor) or fn_is_founder_or_owner(p_actor)) then
    raise exception 'only project managers may create tasks' using errcode = '42501';
  end if;
  if p_title is null or char_length(btrim(p_title)) not between 2 and 140 then
    raise exception 'task title must be 2-140 characters' using errcode = '22023';
  end if;
  if p_due is not null and p_due < date '2020-01-01' then
    raise exception 'due date is not valid' using errcode = '22023';
  end if;
  if not exists (select 1 from projects where id = p_project_id) then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if p_assignee is not null and not fn_is_team(p_assignee) then
    raise exception 'a task can only be assigned to a team member' using errcode = '23514';
  end if;
  insert into project_tasks (project_id, title, assignee_id, due_date, status)
  values (p_project_id, btrim(p_title), p_assignee, p_due, 'todo')
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------- update title / assignee / due date (the caller sends the full desired values). Returns the PREVIOUS assignee (or null). ----------
create or replace function fn_update_task(p_actor uuid, p_task_id uuid, p_title text, p_assignee uuid, p_due date) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_prev_assignee uuid;
  v_found boolean;
begin
  if not (fn_has_permission('manage_projects', p_actor) or fn_is_founder_or_owner(p_actor)) then
    raise exception 'only project managers may edit tasks' using errcode = '42501';
  end if;
  if p_title is null or char_length(btrim(p_title)) not between 2 and 140 then
    raise exception 'task title must be 2-140 characters' using errcode = '22023';
  end if;
  if p_due is not null and p_due < date '2020-01-01' then
    raise exception 'due date is not valid' using errcode = '22023';
  end if;
  select assignee_id, true into v_prev_assignee, v_found from project_tasks where id = p_task_id for update;
  if v_found is null then
    raise exception 'task not found' using errcode = 'P0002';
  end if;
  if p_assignee is not null and not fn_is_team(p_assignee) then
    raise exception 'a task can only be assigned to a team member' using errcode = '23514';
  end if;
  update project_tasks set title = btrim(p_title), assignee_id = p_assignee, due_date = p_due where id = p_task_id;
  return v_prev_assignee;
end;
$$;

-- ---------- change status: the assignee moves their own task; a project manager may move any task. Returns the PREVIOUS status. ----------
create or replace function fn_set_task_status(p_actor uuid, p_task_id uuid, p_status text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_assignee uuid;
  v_prev text;
begin
  if p_status is null or p_status not in ('todo', 'in_progress', 'done') then
    raise exception 'status must be todo, in_progress or done' using errcode = '22023';
  end if;
  select assignee_id, status into v_assignee, v_prev from project_tasks where id = p_task_id for update;
  if v_prev is null then
    raise exception 'task not found' using errcode = 'P0002';
  end if;
  if not (fn_is_team(p_actor) or fn_is_founder_or_owner(p_actor)) then
    raise exception 'only the team may change a task' using errcode = '42501';
  end if;
  -- NULL trap: an unassigned task has v_assignee NULL, and `NULL = actor` is NULL (not false), so it must be guarded explicitly.
  if not ((v_assignee is not null and v_assignee = p_actor) or fn_has_permission('manage_projects', p_actor) or fn_is_founder_or_owner(p_actor)) then
    raise exception 'only the assignee or a project manager may change this task' using errcode = '42501';
  end if;
  if v_prev <> p_status then
    update project_tasks set status = p_status where id = p_task_id;
  end if;
  return v_prev;
end;
$$;

-- ---------- delete ----------
create or replace function fn_delete_task(p_actor uuid, p_task_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not (fn_has_permission('manage_projects', p_actor) or fn_is_founder_or_owner(p_actor)) then
    raise exception 'only project managers may delete tasks' using errcode = '42501';
  end if;
  delete from project_tasks where id = p_task_id;
  if not found then
    raise exception 'task not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function fn_create_task(uuid, uuid, text, uuid, date) from public, anon, authenticated;
revoke execute on function fn_update_task(uuid, uuid, text, uuid, date) from public, anon, authenticated;
revoke execute on function fn_set_task_status(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function fn_delete_task(uuid, uuid) from public, anon, authenticated;
grant execute on function fn_create_task(uuid, uuid, text, uuid, date) to service_role;
grant execute on function fn_update_task(uuid, uuid, text, uuid, date) to service_role;
grant execute on function fn_set_task_status(uuid, uuid, text) to service_role;
grant execute on function fn_delete_task(uuid, uuid) to service_role;
