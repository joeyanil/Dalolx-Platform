-- ============================================================================
-- Phase 13 / Phase 1 — testimonials: a client submits, founders moderate, the public site shows only consented, published ones.
--
-- Until now the table existed (0011) with a team-wide write policy but nothing could create or publish a row, and nothing in the
-- database stopped a public testimonial without the client's consent. This migration:
--   * one testimonial per project (partial unique index);
--   * CHECK  visibility = 'private' OR client_consent_given   (no public testimonial without consent, even through a future bug);
--   * `original_quote`: what the client actually wrote. Set once at submission, never changed (trigger) — founders may edit the
--     published wording (`quote`), but the client's own words are kept forever;
--   * definer functions (service_role only, 0053 pattern): submit / set visibility / edit wording / withdraw consent;
--   * direct DML removed from `authenticated`/`anon` (the old team-wide write policy let ANY team member publish);
--   * the client's organization may read its own testimonials (to see "what we publish" vs "what you wrote").
-- No rating column, no media. Money is never touched (Invariant 14).
-- ============================================================================

-- Existing rows (none in production; defensive for seeded data): keep the client's text, never leave a public row without consent.
alter table testimonials add column original_quote text;
update testimonials set original_quote = quote where original_quote is null;
alter table testimonials alter column original_quote set not null;
update testimonials set visibility = 'private' where visibility = 'public' and not client_consent_given;

alter table testimonials add constraint testimonials_public_needs_consent check (visibility = 'private' or client_consent_given);
alter table testimonials add constraint testimonials_quote_length check (char_length(btrim(quote)) between 10 and 600) not valid;
alter table testimonials add constraint testimonials_author_name_length check (char_length(btrim(author_name)) between 2 and 80) not valid;
create unique index testimonials_one_per_project on testimonials (project_id) where project_id is not null;

-- The client's own words are immutable. Applies to every role, including the service role.
create or replace function fn_testimonials_keep_original() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.original_quote is distinct from old.original_quote then
    raise exception 'the original testimonial text cannot be changed' using errcode = '55000';
  end if;
  return new;
end;
$$;
create trigger testimonials_keep_original before update on testimonials
  for each row execute function fn_testimonials_keep_original();

-- ---------- reads: writes are no longer a policy at all ----------
drop policy testimonials_write on testimonials;
drop policy testimonials_public_read on testimonials;
create policy testimonials_public_read on testimonials for select
  using ((visibility = 'public' and client_consent_given) or fn_is_founder_or_owner());
create policy testimonials_team_read on testimonials for select using (fn_is_team());
create policy testimonials_org_read on testimonials for select
  using (organization_id is not null and fn_is_org_member(organization_id));
revoke insert, update, delete on testimonials from authenticated, anon;

-- ---------- submit (client member of the project's organization; project completed or closed) ----------
create or replace function fn_submit_testimonial(
  p_actor uuid, p_project_id uuid, p_quote text, p_author_name text, p_author_title text, p_consent boolean
) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_org uuid;
  v_status project_status;
  v_id uuid;
begin
  select organization_id, status into v_org, v_status from projects where id = p_project_id;
  if v_org is null then
    raise exception 'project not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from organization_members m where m.organization_id = v_org and m.user_id = p_actor) then
    raise exception 'only a member of the client organization may share feedback' using errcode = '42501';
  end if;
  if v_status not in ('completed', 'closed') then
    raise exception 'feedback can be shared once the project is completed' using errcode = '55000';
  end if;
  if p_quote is null or char_length(btrim(p_quote)) not between 10 and 600 then
    raise exception 'quote must be 10-600 characters' using errcode = '22023';
  end if;
  if p_author_name is null or char_length(btrim(p_author_name)) not between 2 and 80 then
    raise exception 'author name must be 2-80 characters' using errcode = '22023';
  end if;
  if p_author_title is not null and char_length(btrim(p_author_title)) > 80 then
    raise exception 'author title must be at most 80 characters' using errcode = '22023';
  end if;
  if exists (select 1 from testimonials where project_id = p_project_id) then
    raise exception 'feedback was already submitted for this project' using errcode = '23505';
  end if;

  insert into testimonials (organization_id, project_id, quote, original_quote, author_name, author_title, client_consent_given, visibility)
  values (v_org, p_project_id, btrim(p_quote), btrim(p_quote), btrim(p_author_name), nullif(btrim(coalesce(p_author_title, '')), ''),
          coalesce(p_consent, false), 'private')
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------- publish / unpublish (founder or owner; publishing needs the client's consent) ----------
create or replace function fn_set_testimonial_visibility(p_actor uuid, p_id uuid, p_visibility text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_consent boolean;
begin
  if not fn_is_founder_or_owner(p_actor) then
    raise exception 'only a founder or the owner may publish a testimonial' using errcode = '42501';
  end if;
  if p_visibility is null or p_visibility not in ('public', 'private') then
    raise exception 'visibility must be public or private' using errcode = '22023';
  end if;
  select client_consent_given into v_consent from testimonials where id = p_id for update;
  if v_consent is null then
    raise exception 'testimonial not found' using errcode = 'P0002';
  end if;
  if p_visibility = 'public' and not v_consent then
    raise exception 'the client has not given consent to publish' using errcode = '23514';
  end if;
  update testimonials set visibility = p_visibility where id = p_id;
end;
$$;

-- ---------- edit the published wording (founder or owner). Returns the PREVIOUS wording (for the audit trail), or null when nothing changed. ----------
create or replace function fn_edit_testimonial(p_actor uuid, p_id uuid, p_quote text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_current text;
begin
  if not fn_is_founder_or_owner(p_actor) then
    raise exception 'only a founder or the owner may edit a testimonial' using errcode = '42501';
  end if;
  if p_quote is null or char_length(btrim(p_quote)) not between 10 and 600 then
    raise exception 'quote must be 10-600 characters' using errcode = '22023';
  end if;
  select quote into v_current from testimonials where id = p_id for update;
  if v_current is null then
    raise exception 'testimonial not found' using errcode = 'P0002';
  end if;
  if btrim(p_quote) = v_current then
    return null;
  end if;
  update testimonials set quote = btrim(p_quote) where id = p_id;   -- original_quote is never touched (and the trigger forbids it)
  return v_current;
end;
$$;

-- ---------- withdraw consent (a member of the submitting organization). One statement: consent off AND private. ----------
create or replace function fn_withdraw_testimonial(p_actor uuid, p_id uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_org uuid;
  v_consent boolean;
  v_vis text;
begin
  select organization_id, client_consent_given, visibility into v_org, v_consent, v_vis from testimonials where id = p_id for update;
  if not found then
    raise exception 'testimonial not found' using errcode = 'P0002';
  end if;
  if v_org is null or not exists (select 1 from organization_members m where m.organization_id = v_org and m.user_id = p_actor) then
    raise exception 'only a member of the submitting organization may withdraw consent' using errcode = '42501';
  end if;
  if not v_consent and v_vis = 'private' then
    return false;
  end if;
  update testimonials set client_consent_given = false, visibility = 'private' where id = p_id;
  return true;
end;
$$;

revoke execute on function fn_submit_testimonial(uuid, uuid, text, text, text, boolean) from public, anon, authenticated;
revoke execute on function fn_set_testimonial_visibility(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function fn_edit_testimonial(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function fn_withdraw_testimonial(uuid, uuid) from public, anon, authenticated;
grant execute on function fn_submit_testimonial(uuid, uuid, text, text, text, boolean) to service_role;
grant execute on function fn_set_testimonial_visibility(uuid, uuid, text) to service_role;
grant execute on function fn_edit_testimonial(uuid, uuid, text) to service_role;
grant execute on function fn_withdraw_testimonial(uuid, uuid) to service_role;
