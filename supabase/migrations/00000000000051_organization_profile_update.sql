-- ============================================================================
-- Phase 12 — a client's company profile (Master Spec §8.1 Profile: company, country, preferred currency/language).
--
-- organizations_write (0013) lets only the TEAM update an organization, so a client's own org_admin had no way to correct their
-- company name or preferences. The authorization (this org's org_admin, or a team member) lives here, in a definer function
-- called by the server with the service role (EXECUTE for service_role only, like every other definer function — 0038), so the
-- route stays thin and the rule cannot be skipped by a different caller. Parameters left NULL are unchanged; '' clears
-- country/currency/language. Additive.
-- ============================================================================
create or replace function fn_update_organization_profile(
  p_actor_id uuid, p_organization_id uuid, p_name text, p_country text, p_currency text, p_language text
) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_kind text;
begin
  select kind into v_kind from organizations where id = p_organization_id;
  if v_kind is null then
    raise exception 'organization not found' using errcode = 'P0002';
  end if;

  if not (
    fn_is_team(p_actor_id)
    or (v_kind = 'client' and exists (
          select 1 from organization_members m
           where m.organization_id = p_organization_id and m.user_id = p_actor_id and m.org_role = 'org_admin'))
  ) then
    raise exception 'only an org_admin of this organization, or a team member, may edit its profile' using errcode = '42501';
  end if;

  if p_name is not null and (length(btrim(p_name)) = 0 or length(p_name) > 200) then
    raise exception 'organization name must be 1-200 characters' using errcode = '22023';
  end if;
  if p_country is not null and length(p_country) > 100 then
    raise exception 'country is too long' using errcode = '22023';
  end if;
  if p_currency is not null and p_currency <> '' and p_currency !~ '^[A-Z]{3}$' then
    raise exception 'currency must be a 3-letter ISO code' using errcode = '22023';
  end if;
  if p_language is not null and p_language <> '' and p_language !~ '^[a-z]{2}(-[A-Z]{2})?$' then
    raise exception 'language must look like en or en-US' using errcode = '22023';
  end if;

  update organizations
     set name = coalesce(nullif(btrim(p_name), ''), name),
         country = case when p_country is null then country else nullif(btrim(p_country), '') end,
         preferred_currency = case when p_currency is null then preferred_currency else nullif(p_currency, '') end,
         preferred_language = case when p_language is null then preferred_language else nullif(p_language, '') end,
         updated_at = now()
   where id = p_organization_id;
end;
$$;

revoke execute on function fn_update_organization_profile(uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function fn_update_organization_profile(uuid, uuid, text, text, text, text) to service_role;
