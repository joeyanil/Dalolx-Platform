-- ============================================================================
-- Phase 13 / Phase 2 — case-study images (founder/owner only).
--
-- `portfolio_media` existed (0011) with a founder-write RLS policy but nothing could add an image, and no alt text was stored.
-- This migration:
--   * `alt_text` (required, 1-160 chars) on every image — a public page never shows an image without a description;
--   * one file can back at most one media row (partial unique index);
--   * definer functions (service_role only, 0053 pattern): add / move / set alt text / remove;
--       - add: caller is founder/owner; file is category `portfolio_public`, `active`, uploaded by a founder/owner; max 8 per case study;
--              sort_order is assigned by the function (cover = lowest);
--       - remove: deletes the media row AND schedules the file for deletion in the same transaction (the reconciliation job finishes it);
--   * direct DML on portfolio_media removed from `authenticated`/`anon` (the old founder-write policy is dropped: writes only via fn_*);
--   * `portfolio_projects` keeps its existing founder-only RLS write policy for the text fields.
-- Money is never touched (Invariant 14).
-- ============================================================================

alter table portfolio_media add column alt_text text;
update portfolio_media set alt_text = 'Case study image' where alt_text is null;
alter table portfolio_media alter column alt_text set not null;
alter table portfolio_media add constraint portfolio_media_alt_text_length check (char_length(btrim(alt_text)) between 1 and 160);
create unique index portfolio_media_one_per_file on portfolio_media (file_id) where file_id is not null;
create index portfolio_media_project_order on portfolio_media (portfolio_project_id, sort_order);

-- ---------- lockdown: writes only through the functions below ----------
drop policy portfolio_media_write on portfolio_media;
revoke insert, update, delete on portfolio_media from authenticated, anon;

-- ---------- add an image ----------
create or replace function fn_add_portfolio_media(p_actor uuid, p_portfolio_id uuid, p_file_id uuid, p_alt text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_category file_category;
  v_state file_lifecycle_state;
  v_uploader uuid;
  v_count int;
  v_id uuid;
begin
  if not fn_is_founder_or_owner(p_actor) then
    raise exception 'only a founder or the owner may manage case-study images' using errcode = '42501';
  end if;
  if p_alt is null or char_length(btrim(p_alt)) not between 1 and 160 then
    raise exception 'alt text must be 1-160 characters' using errcode = '22023';
  end if;
  -- Lock the case study so two concurrent adds cannot both pass the count check.
  perform 1 from portfolio_projects where id = p_portfolio_id for update;
  if not found then
    raise exception 'case study not found' using errcode = 'P0002';
  end if;
  select category, lifecycle_state, uploaded_by into v_category, v_state, v_uploader from files where id = p_file_id;
  if v_category is null then
    raise exception 'file not found' using errcode = 'P0002';
  end if;
  if v_category <> 'portfolio_public' then
    raise exception 'file is not a portfolio image' using errcode = '22023';
  end if;
  if v_state <> 'active' then
    raise exception 'file upload is not finished' using errcode = '55000';
  end if;
  if not fn_is_founder_or_owner(v_uploader) then
    raise exception 'file was not uploaded by a founder or the owner' using errcode = '42501';
  end if;
  if exists (select 1 from portfolio_media where file_id = p_file_id) then
    raise exception 'file is already used by a case study' using errcode = '23505';
  end if;
  select count(*) into v_count from portfolio_media where portfolio_project_id = p_portfolio_id;
  if v_count >= 8 then
    raise exception 'a case study can have at most 8 images' using errcode = '54000';
  end if;

  insert into portfolio_media (portfolio_project_id, file_id, sort_order, alt_text)
  values (p_portfolio_id, p_file_id, v_count, btrim(p_alt))
  returning id into v_id;
  update portfolio_projects set updated_at = now() where id = p_portfolio_id;
  return v_id;
end;
$$;

-- ---------- move up/down (swaps with the neighbour; returns false when already at the edge) ----------
create or replace function fn_move_portfolio_media(p_actor uuid, p_media_id uuid, p_direction text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_portfolio uuid;
  v_order int;
  v_other uuid;
  v_other_order int;
begin
  if not fn_is_founder_or_owner(p_actor) then
    raise exception 'only a founder or the owner may manage case-study images' using errcode = '42501';
  end if;
  if p_direction is null or p_direction not in ('up', 'down') then
    raise exception 'direction must be up or down' using errcode = '22023';
  end if;
  select portfolio_project_id, sort_order into v_portfolio, v_order from portfolio_media where id = p_media_id;
  if v_portfolio is null then
    raise exception 'image not found' using errcode = 'P0002';
  end if;
  perform 1 from portfolio_projects where id = v_portfolio for update;
  -- re-read under the lock
  select sort_order into v_order from portfolio_media where id = p_media_id;

  if p_direction = 'up' then
    select id, sort_order into v_other, v_other_order from portfolio_media
      where portfolio_project_id = v_portfolio and sort_order < v_order order by sort_order desc limit 1;
  else
    select id, sort_order into v_other, v_other_order from portfolio_media
      where portfolio_project_id = v_portfolio and sort_order > v_order order by sort_order asc limit 1;
  end if;
  if v_other is null then
    return false;
  end if;
  update portfolio_media set sort_order = v_other_order where id = p_media_id;
  update portfolio_media set sort_order = v_order where id = v_other;
  update portfolio_projects set updated_at = now() where id = v_portfolio;
  return true;
end;
$$;

-- ---------- change the alt text ----------
create or replace function fn_set_portfolio_media_alt(p_actor uuid, p_media_id uuid, p_alt text) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_portfolio uuid;
begin
  if not fn_is_founder_or_owner(p_actor) then
    raise exception 'only a founder or the owner may manage case-study images' using errcode = '42501';
  end if;
  if p_alt is null or char_length(btrim(p_alt)) not between 1 and 160 then
    raise exception 'alt text must be 1-160 characters' using errcode = '22023';
  end if;
  update portfolio_media set alt_text = btrim(p_alt) where id = p_media_id returning portfolio_project_id into v_portfolio;
  if v_portfolio is null then
    raise exception 'image not found' using errcode = 'P0002';
  end if;
  update portfolio_projects set updated_at = now() where id = v_portfolio;
  return v_portfolio;
end;
$$;

-- ---------- remove an image: delete the row AND schedule the file for deletion (one transaction) ----------
create or replace function fn_remove_portfolio_media(p_actor uuid, p_media_id uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_portfolio uuid;
  v_file uuid;
begin
  if not fn_is_founder_or_owner(p_actor) then
    raise exception 'only a founder or the owner may manage case-study images' using errcode = '42501';
  end if;
  select portfolio_project_id, file_id into v_portfolio, v_file from portfolio_media where id = p_media_id;
  if v_portfolio is null then
    raise exception 'image not found' using errcode = 'P0002';
  end if;
  perform 1 from portfolio_projects where id = v_portfolio for update;

  delete from portfolio_media where id = p_media_id;           -- file_id is ON DELETE RESTRICT: the row goes first
  if v_file is not null then
    update files set lifecycle_state = 'scheduled_for_deletion', updated_at = now() where id = v_file;
  end if;
  -- keep the order contiguous (0..n-1) so "cover = first" and the next add stay consistent
  with ordered as (
    select id, row_number() over (order by sort_order, id) - 1 as rn from portfolio_media where portfolio_project_id = v_portfolio
  )
  update portfolio_media m set sort_order = o.rn from ordered o where m.id = o.id and m.sort_order <> o.rn;
  update portfolio_projects set updated_at = now() where id = v_portfolio;
  return v_portfolio;
end;
$$;

revoke execute on function fn_add_portfolio_media(uuid, uuid, uuid, text) from public, anon, authenticated;
revoke execute on function fn_move_portfolio_media(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function fn_set_portfolio_media_alt(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function fn_remove_portfolio_media(uuid, uuid) from public, anon, authenticated;
grant execute on function fn_add_portfolio_media(uuid, uuid, uuid, text) to service_role;
grant execute on function fn_move_portfolio_media(uuid, uuid, text) to service_role;
grant execute on function fn_set_portfolio_media_alt(uuid, uuid, text) to service_role;
grant execute on function fn_remove_portfolio_media(uuid, uuid) to service_role;
