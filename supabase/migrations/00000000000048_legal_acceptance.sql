-- ============================================================================
-- Phase 11 — legal-document acceptance records (Master Spec §15.2, §21).
--
-- Gap found in review: site_content already versions the legal documents and the public pages render the latest
-- published one, but NOTHING recorded who accepted which version. §15.2 requires: document, exact version, timestamp,
-- user, relevant project, acceptance event; no re-acceptance of an unchanged document; re-acceptance when MATERIAL terms
-- change. Owner decisions (Phase 11): acceptance at sign-up (Terms of Service + Privacy Policy) and when a client accepts
-- a project agreement (payment, refund, scope-change and IP terms recorded against that project); re-acceptance only for
-- versions the owner marks material; only PUBLISHED documents are ever required, so sign-up works while the legal text is
-- still a [PENDING — LEGAL] placeholder.
--
-- 1. site_content.material_change    set by the owner when publishing a version
-- 2. a published version is IMMUTABLE  an acceptance points at an exact version; editing its text afterwards would make
--                                      every record of it false. (The API only ever inserts new versions.)
-- 3. legal_acceptances                 append-only evidence, FK to the exact (key, version)
-- 4. fn_record_legal_acceptance / fn_record_project_legal_acceptances / fn_accept_contract_with_legal /
--    fn_pending_legal_acceptances      server-only (service_role), like every other definer function (0038)
-- Additive only.
-- ============================================================================

alter table site_content add column if not exists material_change boolean not null default false;

-- ---- 2. published versions are immutable ----
create or replace function trg_fn_site_content_published_immutable() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.published_at is not null then
      raise exception 'published site_content version %/% cannot be deleted — acceptance records may reference it', old.key, old.version
        using errcode = '23514';
    end if;
    return old;
  end if;
  -- UPDATE: an unpublished draft may change freely, and publishing it (published_at null -> value) is allowed.
  if old.published_at is not null
     and (new.key is distinct from old.key or new.version is distinct from old.version
          or new.content is distinct from old.content or new.material_change is distinct from old.material_change
          or new.published_at is distinct from old.published_at) then
    raise exception 'published site_content version %/% is immutable — publish a new version instead', old.key, old.version
      using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger trg_site_content_published_immutable
  before update or delete on site_content
  for each row execute function trg_fn_site_content_published_immutable();

-- ---- 3. the acceptance records ----
create table legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  document_key text not null,
  document_version int not null,
  event text not null check (event in ('signup', 'first_acceptance', 'reacceptance', 'project_agreement')),
  project_id uuid references projects(id) on delete restrict,
  accepted_at timestamptz not null default now(),
  -- the EXACT version, not "whatever the page says now"
  constraint legal_acceptances_exact_version foreign key (document_key, document_version)
    references site_content (key, version) on delete restrict,
  constraint legal_acceptances_project_iff_project_event check ((event = 'project_agreement') = (project_id is not null))
);
-- "Users never re-accept an unchanged document": one record per user per version per context.
create unique index legal_acceptances_once
  on legal_acceptances (user_id, document_key, document_version, coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index legal_acceptances_user_idx on legal_acceptances (user_id, document_key);
create index legal_acceptances_project_idx on legal_acceptances (project_id) where project_id is not null;

create or replace function trg_fn_legal_acceptances_readonly() returns trigger
language plpgsql as $$
begin
  raise exception 'legal_acceptances is append-only — no UPDATE or DELETE, ever, for any role'
    using errcode = '23514';
end;
$$;
create trigger trg_legal_acceptances_readonly
  before update or delete on legal_acceptances
  for each row execute function trg_fn_legal_acceptances_readonly();

alter table legal_acceptances enable row level security;
alter table legal_acceptances force row level security;
-- Own records, or founders/owner for evidence. No INSERT/UPDATE/DELETE policy for any interactive role: rows are
-- written only by the definer functions below, called by server code with the service role.
create policy legal_acceptances_read on legal_acceptances for select
  using (user_id = auth.uid() or fn_is_founder_or_owner());
revoke insert, update, delete, truncate on legal_acceptances from anon, authenticated;
revoke all on legal_acceptances from anon;

-- ---- 4. functions ----
-- Events: signup (ticked at registration), first_acceptance (existing user's first acceptance of a document, e.g. it was
-- published after they joined, or they joined by invitation), reacceptance (after a material change), project_agreement.
-- Record that p_user_id accepted EXACTLY version p_document_version. The version must exist and be published: you cannot
-- accept a draft or a version that does not exist. Idempotent (a repeat is a no-op); returns whether a row was written.
create or replace function fn_record_legal_acceptance(
  p_user_id uuid, p_document_key text, p_document_version int, p_event text, p_project_id uuid default null
) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_rows int;
begin
  if p_event not in ('signup', 'first_acceptance', 'reacceptance', 'project_agreement') then
    raise exception 'unknown acceptance event %', p_event using errcode = '22023';
  end if;
  if not exists (
    select 1 from site_content
     where key = p_document_key and version = p_document_version and published_at is not null and published_at <= now()
  ) then
    raise exception 'document % version % is not published', p_document_key, p_document_version using errcode = '23514';
  end if;

  insert into legal_acceptances (user_id, document_key, document_version, event, project_id)
  values (p_user_id, p_document_key, p_document_version, p_event, p_project_id)
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

-- What must this user still accept? Account-level documents only (Terms of Service, Privacy Policy). A document is
-- pending when it has a published version AND either (a) the user has never accepted any version, or (b) a MATERIAL
-- version has been published after the newest one they accepted. They accept the LATEST published version.
create or replace function fn_pending_legal_acceptances(p_user_id uuid)
returns table (document_key text, document_version int)
language sql stable security definer set search_path = public, pg_temp as $$
  with required(k) as (values ('terms_of_service'), ('privacy_policy')),
  latest as (
    select r.k, max(sc.version) as v
      from required r join site_content sc on sc.key = r.k and sc.published_at is not null and sc.published_at <= now()
     group by r.k
  ),
  accepted as (
    select la.document_key as k, max(la.document_version) as v
      from legal_acceptances la
     where la.user_id = p_user_id and la.project_id is null
     group by la.document_key
  )
  select l.k, l.v
    from latest l left join accepted a on a.k = l.k
   where a.v is null
      or exists (
        select 1 from site_content sc
         where sc.key = l.k and sc.published_at is not null and sc.published_at <= now()
           and sc.version > a.v and sc.material_change
      );
$$;

-- Project-agreement documents: whichever PUBLISHED version of each is in force right now is recorded against the project.
-- A document that is still an unpublished placeholder is skipped (nothing to accept yet). Returns how many were recorded.
create or replace function fn_record_project_legal_acceptances(p_user_id uuid, p_project_id uuid)
returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_key text;
  v_version int;
  v_count int := 0;
begin
  foreach v_key in array array['payment_terms', 'refund_cancellation_policy', 'scope_change_policy', 'ip_ownership_terms'] loop
    select max(version) into v_version from site_content
     where key = v_key and published_at is not null and published_at <= now();
    if v_version is not null and fn_record_legal_acceptance(p_user_id, v_key, v_version, 'project_agreement', p_project_id) then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

-- Accept a contract AND record the project-level legal acceptances in ONE transaction: a contract can never be accepted
-- without its legal record, nor a legal record exist for a contract that was not accepted. fn_accept_contract is unchanged
-- and keeps all of its own checks (client-org membership, stale-view protection, already-accepted).
create or replace function fn_accept_contract_with_legal(
  p_contract_version_id uuid, p_actor_id uuid, p_expected_version_number int, p_expected_document_hash text
) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_project_id uuid;
begin
  perform fn_accept_contract(p_contract_version_id, p_actor_id, p_expected_version_number, p_expected_document_hash);
  select c.project_id into v_project_id
    from contract_versions cv join contracts c on c.id = cv.contract_id
   where cv.id = p_contract_version_id;
  return fn_record_project_legal_acceptances(p_actor_id, v_project_id);
end;
$$;

revoke execute on function fn_record_legal_acceptance(uuid, text, int, text, uuid) from public, anon, authenticated;
revoke execute on function fn_pending_legal_acceptances(uuid) from public, anon, authenticated;
revoke execute on function fn_record_project_legal_acceptances(uuid, uuid) from public, anon, authenticated;
revoke execute on function fn_accept_contract_with_legal(uuid, uuid, int, text) from public, anon, authenticated;
grant execute on function fn_record_legal_acceptance(uuid, text, int, text, uuid) to service_role;
grant execute on function fn_pending_legal_acceptances(uuid) to service_role;
grant execute on function fn_record_project_legal_acceptances(uuid, uuid) to service_role;
grant execute on function fn_accept_contract_with_legal(uuid, uuid, int, text) to service_role;

-- ---- placeholders ----
-- Version 1 of each required document as a HIDDEN draft (published_at null): the structure exists and is versioned, nothing
-- is public, nobody is asked to accept it. The owner publishes real text from the dashboard as the next version.
insert into site_content (key, version, content, published_at)
select k, 1, '[PENDING — LEGAL] Placeholder. This document has not been published yet.', null
  from unnest(array['terms_of_service', 'privacy_policy', 'service_agreement', 'payment_terms', 'refund_cancellation_policy',
                    'scope_change_policy', 'ip_ownership_terms', 'acceptable_use_policy', 'cybersecurity_testing_terms',
                    'managed_service_terms']) as k
on conflict (key, version) do nothing;
