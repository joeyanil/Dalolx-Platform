-- pgTAP test: EXECUTE privileges on SECURITY DEFINER functions (Phase 10, migration 0038).
-- Invariants 0, 3, 4, 5, 8 (defense in depth): a SECURITY DEFINER mutation function trusts its
-- p_actor_id-style argument because only the already-authenticated server route should call it.
-- Migration 0028 revoked from anon/authenticated but NOT from PUBLIC, so every role kept
-- EXECUTE and any logged-in user could call them through /rest/v1/rpc/. This file is the
-- enumerating regression guard: it covers every function that exists NOW and, via the
-- default-privilege check, every function a later migration adds.
begin;
select plan(9);

-- The ONLY SECURITY DEFINER functions the querying role may execute: read-only predicates that
-- RLS policies evaluate as the caller. Anything added here needs a reviewed reason.
create temp table allowed_predicates(name text primary key) on commit drop;
insert into allowed_predicates values
  ('fn_has_permission'), ('fn_is_team'), ('fn_is_owner'), ('fn_is_founder_or_owner'), ('fn_is_org_member'),
  ('fn_is_project_accessible'), ('fn_is_conversation_member'), ('fn_is_conversation_participant'),
  ('fn_shares_conversation_with');
grant select on allowed_predicates to public;

-- 1. No other definer function is reachable by anon / authenticated / PUBLIC.
select is_empty(
  $$ select p.proname
     from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
       and p.prorettype <> 'trigger'::regtype
       and p.proname not in (select name from allowed_predicates)
       and (has_function_privilege('anon', p.oid, 'EXECUTE')
         or has_function_privilege('authenticated', p.oid, 'EXECUTE')
         or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0)) $$,
  'no SECURITY DEFINER mutation function is executable by anon, authenticated or PUBLIC'
);

-- 2. ...but the server's admin role (service_role) still can call every one of them.
select is_empty(
  $$ select p.proname from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
       and p.prorettype <> 'trigger'::regtype
       and not has_function_privilege('service_role', p.oid, 'EXECUTE') $$,
  'service_role (the admin client) can execute every definer function'
);

-- 3. Safety net against breaking RLS: every function a policy calls stays executable by authenticated.
select is_empty(
  $$ select distinct m[1] from pg_policies,
       regexp_matches(coalesce(qual,'') || ' ' || coalesce(with_check,''), '(fn_[a-z_]+)\(', 'g') m
     where schemaname = 'public'
       and not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                       and p.proname = m[1] and has_function_privilege('authenticated', p.oid, 'EXECUTE')) $$,
  'every function referenced by an RLS policy is still executable by authenticated'
);

-- 4. The allowlist is not stale: each name still exists (a rename must update this list on purpose).
select is_empty(
  $$ select name from allowed_predicates a
     where not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = a.name) $$,
  'every allowlisted predicate exists'
);

-- 5-7. Behavioural, as the REAL authenticated role: the three exploits demonstrated in Phase 10.
insert into auth.users (id, email) values ('23000000-0000-0000-0000-000000000001', 'attacker@test');
insert into organizations (id, name, kind) values ('23000000-0000-0000-0000-0000000000a1', 'Victim', 'client');
insert into payments (id, organization_id, amount, currency, method, status, submitted_by)
  values ('23000000-0000-0000-0000-0000000000e1', '23000000-0000-0000-0000-0000000000a1', 500, 'USD', 'cbe', 'submitted',
          '23000000-0000-0000-0000-000000000001');
set local role authenticated;
select set_config('app.current_user_id', '23000000-0000-0000-0000-000000000001', true);
select throws_ok(
  $$ select fn_verify_payment('23000000-0000-0000-0000-0000000000e1', '23000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'an authenticated user cannot call fn_verify_payment directly (Invariants 4/5)'
);
select throws_ok(
  $$ select fn_issue_reauth_token('23000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'an authenticated user cannot mint their own step-up token (04 §6)'
);
select throws_ok(
  $$ select fn_grant_owner('23000000-0000-0000-0000-000000000001', '23000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'an authenticated user cannot call fn_grant_owner directly (Invariant 1)'
);
reset role;

-- 8. And the payment is untouched.
select is((select status from payments where id = '23000000-0000-0000-0000-0000000000e1'), 'submitted',
  'the victim payment is still submitted after the attempted direct call');

-- 9. Secure by default: a function created by a LATER migration is closed unless explicitly opened.
create function public.zz_probe_future_fn() returns int language sql security definer as $$ select 1 $$;
select ok(
  not has_function_privilege('authenticated', 'public.zz_probe_future_fn()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.zz_probe_future_fn()', 'EXECUTE'),
  'a newly created function is NOT executable by anon/authenticated by default'
);

select * from finish();
rollback;
