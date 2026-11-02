-- Phase 7 (Notifications) — backend. Per 02_DATABASE_SPEC.md §10 vs the
-- actual 0009 migration: spec calls for `notifications.title/body/link`
-- (denormalized display fields captured at fan-out time); 0009 never added
-- them. Per this repo's own authority order ("if code and spec disagree,
-- fix the code"), fixed here rather than left as a doc/code mismatch —
-- also the materially better design: the notification list never needs to
-- reconstruct human-readable text from a `payload` jsonb blob + event_type
-- at read time, and a later change to how an event type is phrased can't
-- silently reword historical notifications.
--
-- fn_emit_notification_event is the ONLY way anything gets written to
-- notification_events/notifications (0009's own comment: "system-write-only,
-- no direct user insert path anywhere in the API surface"). It is
-- SECURITY DEFINER, which — unlike a bare RLS-protected table — completely
-- bypasses notification_events' founder-only SELECT policy and
-- notifications' owner-only insert posture from the inside. That means the
-- one thing actually standing between "any authenticated user" and "spam
-- arbitrary notifications into any other user's inbox" is whether this
-- function's own EXECUTE privilege is world-callable — so it is explicitly
-- revoked from anon/authenticated below. This function is only ever meant
-- to be called by src/server/notifications/events.ts over the admin
-- (service-role) client, which bypasses EXECUTE grants entirely, same as
-- every other SECURITY DEFINER function in this codebase already relies on.
alter table notifications add column title text not null default '';
alter table notifications alter column title drop default;
alter table notifications add column body text;
alter table notifications add column link text;

create or replace function fn_emit_notification_event(
  p_event_type text,
  p_entity_type text,
  p_entity_id uuid,
  p_priority text,
  p_payload jsonb,
  p_title text,
  p_body text,
  p_link text,
  p_recipient_user_ids uuid[]
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_event_id uuid;
  v_recipient uuid;
  v_in_app_enabled boolean;
begin
  if p_priority not in ('critical','important','normal') then
    raise exception 'invalid priority %', p_priority using errcode = '23514';
  end if;
  if p_title is null or btrim(p_title) = '' then
    raise exception 'a notification needs a title' using errcode = '23514';
  end if;

  insert into notification_events (event_type, entity_type, entity_id, priority, payload)
  values (p_event_type, p_entity_type, p_entity_id, p_priority, p_payload)
  returning id into v_event_id;

  if p_recipient_user_ids is not null then
    foreach v_recipient in array p_recipient_user_ids loop
      -- Critical always delivers in-app regardless of preference (06 §10);
      -- absence of a notification_preferences row means "enabled" (the
      -- column's own default), not "unset" — an explicit `not found` check,
      -- not coalesce(), since coalesce over zero rows never even runs.
      if p_priority = 'critical' then
        v_in_app_enabled := true;
      else
        select enabled into v_in_app_enabled
        from notification_preferences
        where user_id = v_recipient and channel = 'in_app' and event_type = p_event_type;
        if not found then
          v_in_app_enabled := true;
        end if;
      end if;

      if v_in_app_enabled then
        insert into notifications (user_id, notification_event_id, title, body, link)
        values (v_recipient, v_event_id, p_title, p_body, p_link);
      end if;
    end loop;
  end if;

  return v_event_id;
end;
$$;

revoke execute on function fn_emit_notification_event(text, text, uuid, text, jsonb, text, text, text, uuid[]) from public;
