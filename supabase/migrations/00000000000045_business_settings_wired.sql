-- ============================================================================
-- Phase 11 — make two business settings real, and apply the founders' chosen values.
--
-- Found while reviewing the settings with the owner: `milestone_review_deadline_days` was seeded in 0014 but
-- NEVER READ — fn_deliver_milestone (0021) hardcoded `interval '5 days'`, so editing the setting through the
-- admin API would have silently done nothing. Master Spec §5.3/§5.4 require these periods to be configurable
-- in system_settings, "not hard-coded".
--
-- 1. fn_deliver_milestone now reads the setting. A missing / non-numeric / non-positive value falls back to 7
--    (the founders' chosen value) rather than failing a delivery over a settings problem.
--    Same signature, so existing EXECUTE grants (service_role only, 0038) are untouched.
-- 2. Founder decisions (Phase 11): review period 7 days; on-hold reminder ladder at day 2, 5 and 10.
--    Updated ONLY where the row still holds the seeded placeholder, so a value a founder has already
--    changed through the admin API is never overwritten.
-- Deposit stays 50%; that default is applied in the application (src/server/settings/numeric-setting.ts).
-- ============================================================================

update system_settings set value = '7'::jsonb, updated_at = now()
  where key = 'milestone_review_deadline_days' and value = '5'::jsonb;

update system_settings set value = '[2, 5, 10]'::jsonb, updated_at = now()
  where key = 'on_hold_reminder_days' and value = '[3, 7]'::jsonb;

create or replace function fn_deliver_milestone(p_milestone_id uuid, p_actor_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_project_id uuid;
  v_current_status text;
  v_days numeric;
begin
  select project_id, status into v_project_id, v_current_status from milestones where id = p_milestone_id;
  if v_project_id is null then
    raise exception 'milestone % not found', p_milestone_id using errcode = 'P0002';
  end if;
  if v_current_status not in ('pending', 'in_progress', 'revision_requested') then
    raise exception 'milestone % cannot be delivered from status %', p_milestone_id, v_current_status using errcode = '23514';
  end if;

  -- jsonb_typeof guard: only a JSON number is trusted; a string/array/object (a mistyped edit) falls back.
  select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end
    into v_days from system_settings where key = 'milestone_review_deadline_days';
  if v_days is null or v_days <= 0 or v_days > 90 then v_days := 7; end if;

  update milestones
    set status = 'milestone_review', delivered_at = now(),
        first_review_deadline = now() + make_interval(days => v_days::int), updated_at = now()
    where id = p_milestone_id;

  perform fn_transition_project_status(v_project_id, 'milestone_review', p_actor_id, 'milestone delivered');
end;
$$;
