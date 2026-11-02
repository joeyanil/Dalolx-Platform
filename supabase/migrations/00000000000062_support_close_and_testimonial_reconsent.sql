-- ============================================================================
-- Phase 13 follow-up — two small client actions that were deferred at the end of Phase 13 and are now decided:
--
--   fn_close_support_request(actor, request)       a member of the client organization closes their own request.
--                                                  Closed is final (the team cannot reopen it either — 0061); a client who needs more
--                                                  opens a follow-up request instead (`follows_request_id`, already supported).
--   fn_regrant_testimonial_consent(actor, testimonial)
--                                                  a member of the submitting organization gives consent again after withdrawing it.
--                                                  Consent comes back; the testimonial stays PRIVATE. Only a founder/owner can publish it
--                                                  again (fn_set_testimonial_visibility, 0055), so the client can never publish by themselves.
-- Both are write functions for service_role only (0053 pattern). No money is touched (Invariant 14).
-- ============================================================================

create or replace function fn_close_support_request(p_actor uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  r support_requests%rowtype;
begin
  select * into r from support_requests where id = p_id for update;
  if not found then
    raise exception 'support request not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from organization_members m where m.organization_id = r.organization_id and m.user_id = p_actor) then
    raise exception 'only a member of the requesting organization may close this request' using errcode = '42501';
  end if;
  if r.status = 'closed' then
    raise exception 'this request is already closed' using errcode = '55000';
  end if;
  update support_requests set status = 'closed', resolved_at = coalesce(resolved_at, now()), updated_at = now() where id = p_id;
end;
$$;

-- Returns true when consent was actually switched back on, false when it already was.
create or replace function fn_regrant_testimonial_consent(p_actor uuid, p_id uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_org uuid;
  v_consent boolean;
begin
  select organization_id, client_consent_given into v_org, v_consent from testimonials where id = p_id for update;
  if not found then
    raise exception 'testimonial not found' using errcode = 'P0002';
  end if;
  if v_org is null or not exists (select 1 from organization_members m where m.organization_id = v_org and m.user_id = p_actor) then
    raise exception 'only a member of the submitting organization may give consent' using errcode = '42501';
  end if;
  if v_consent then
    return false;
  end if;
  update testimonials set client_consent_given = true where id = p_id;   -- visibility is left exactly as it is (private after a withdrawal)
  return true;
end;
$$;

revoke execute on function fn_close_support_request(uuid, uuid) from public, anon, authenticated;
revoke execute on function fn_regrant_testimonial_consent(uuid, uuid) from public, anon, authenticated;
grant execute on function fn_close_support_request(uuid, uuid) to service_role;
grant execute on function fn_regrant_testimonial_consent(uuid, uuid) to service_role;
