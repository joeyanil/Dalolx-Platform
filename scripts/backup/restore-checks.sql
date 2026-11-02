-- Post-restore checks. One row per check: name | failures (0 = pass). Run with `psql -Atf`.
-- These re-assert the SECURITY posture, not just "rows came back": a restore that silently drops the
-- REVOKE/GRANT state or RLS flags would hand every logged-in user the Phase 10 F-4 hole again.

-- 1. RLS enabled AND forced on every public table (same rule as supabase/tests/24).
select 'rls_enabled_and_forced_on_every_public_table',
       count(*) from pg_class c
 where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p')
   and not (c.relrowsecurity and c.relforcerowsecurity);

-- 2. No SECURITY DEFINER mutation function executable by anon / authenticated / PUBLIC (supabase/tests/23).
--    The allowlist is that test's list of read-only RLS predicates.
select 'no_definer_function_executable_by_public_roles',
       count(*) from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
   and p.prorettype <> 'trigger'::regtype
   and p.proname not in ('fn_has_permission','fn_is_team','fn_is_owner','fn_is_founder_or_owner','fn_is_org_member',
                         'fn_is_project_accessible','fn_is_conversation_member','fn_is_conversation_participant',
                         'fn_shares_conversation_with')
   and (has_function_privilege('anon', p.oid, 'EXECUTE')
     or has_function_privilege('authenticated', p.oid, 'EXECUTE')
     or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0));

-- 3. The immutability triggers survived (Invariant 12: audit_logs is append-only).
select 'audit_logs_immutability_triggers_present',
       case when count(*) >= 1 then 0 else 1 end
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
 where c.relname = 'audit_logs' and not t.tgisinternal;

-- 3b. The Phase 11 legal-evidence protections survived too: acceptance records are append-only, and a published
--     site_content version (the exact text people accepted) cannot be edited or deleted.
select 'legal_evidence_protection_triggers_present',
       (select case when count(*) >= 1 then 0 else 1 end from pg_trigger t join pg_class c on c.oid = t.tgrelid
         where c.relname = 'legal_acceptances' and not t.tgisinternal)
     + (select case when count(*) >= 1 then 0 else 1 end from pg_trigger t join pg_class c on c.oid = t.tgrelid
         where c.relname = 'site_content' and t.tgname = 'trg_site_content_published_immutable');

-- 4. service_role can still execute the definer functions the server calls (the admin client would break otherwise).
select 'service_role_can_execute_definer_functions',
       count(*) from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
   and p.prorettype <> 'trigger'::regtype
   and not has_function_privilege('service_role', p.oid, 'EXECUTE');
