-- Functional verification — proves the triggers/functions/RLS actually DO what
-- migration 0012/0013's comments claim, rather than just being syntactically valid.
-- Run against the local test DB after migrations + 00_local_auth_stub.sql.
\set ON_ERROR_STOP off
set client_min_messages to warning;

\echo '=== Seed two client orgs + users, one team member, plus test the bootstrap owner ==='
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000001', 'joey@dalolx.test'),        -- owner
  ('00000000-0000-0000-0000-000000000002', 'engineer@dalolx.test'),    -- team, non-founder
  ('00000000-0000-0000-0000-000000000003', 'clientA@acme.test'),       -- org A member
  ('00000000-0000-0000-0000-000000000004', 'clientB@globex.test');     -- org B member

select fn_grant_owner('00000000-0000-0000-0000-000000000001', null);

insert into user_roles (user_id, role_id, approved_by)
select '00000000-0000-0000-0000-000000000002', id, '00000000-0000-0000-0000-000000000001' from roles where key = 'engineer';

insert into organizations (id, name, kind) values
  ('00000000-0000-0000-0000-0000000000a1', 'Acme Co', 'client'),
  ('00000000-0000-0000-0000-0000000000b1', 'Globex Inc', 'client');
insert into organization_members (organization_id, user_id, org_role) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000003', 'org_admin'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000004', 'org_admin');

insert into projects (id, organization_id, title, status, commercial_model, delivery_model)
values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1',
        'Acme Website Rebuild', 'submitted', 'fixed_project', 'build_and_handoff');

\echo ''
\echo '=== TEST 1: system_owners has exactly one row after bootstrap ==='
select count(*) as owner_row_count, (count(*) = 1) as pass from system_owners;

\echo ''
\echo '=== TEST 2: valid transition SUBMITTED -> UNDER_REVIEW succeeds ==='
select fn_transition_project_status('00000000-0000-0000-0000-0000000000c1'::uuid, 'under_review', '00000000-0000-0000-0000-000000000001', 'test');
select status as should_be_under_review from projects where id = '00000000-0000-0000-0000-0000000000c1';

\echo ''
\echo '=== TEST 3: invalid transition UNDER_REVIEW -> COMPLETED is rejected (expect ERROR below) ==='
select fn_transition_project_status('00000000-0000-0000-0000-0000000000c1'::uuid, 'completed', '00000000-0000-0000-0000-000000000001', 'invalid jump');

\echo ''
\echo '=== TEST 4: DEPOSIT_PENDING -> IN_PROGRESS refused with no verified payment (expect ERROR) ==='
update projects set status = 'deposit_pending' where id = '00000000-0000-0000-0000-0000000000c1';
insert into invoices (id, project_id, amount, currency, status)
values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 1000.00, 'USD', 'issued');
select fn_transition_project_status('00000000-0000-0000-0000-0000000000c1'::uuid, 'in_progress', '00000000-0000-0000-0000-000000000001', 'should fail, no payment yet');

\echo ''
\echo '=== TEST 5: submit + verify a payment, confirm auto-transition to IN_PROGRESS fires ==='
insert into payments (id, organization_id, amount, currency, method, status, submitted_by)
values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', 1000.00, 'USD', 'bank_transfer', 'submitted', '00000000-0000-0000-0000-000000000003');
insert into payment_allocations (payment_id, invoice_id, amount)
values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d1', 1000.00);
select fn_verify_payment('00000000-0000-0000-0000-0000000000e1'::uuid, '00000000-0000-0000-0000-000000000002');
select status as should_be_in_progress from projects where id = '00000000-0000-0000-0000-0000000000c1';

\echo ''
\echo '=== TEST 6: double-verify is a safe idempotent no-op (expect NO error, status stays verified) ==='
select fn_verify_payment('00000000-0000-0000-0000-0000000000e1'::uuid, '00000000-0000-0000-0000-000000000002');
select status as still_verified, verified_at is not null as has_verified_at from payments where id = '00000000-0000-0000-0000-0000000000e1';

\echo ''
\echo '=== TEST 7: Invariant 4 — direct UPDATE on a verified payment is rejected (expect ERROR) ==='
update payments set amount = 9999.00 where id = '00000000-0000-0000-0000-0000000000e1';

\echo ''
\echo '=== TEST 8: Invariant 4 — DELETE on a verified payment is rejected (expect ERROR) ==='
delete from payments where id = '00000000-0000-0000-0000-0000000000e1';

\echo ''
\echo '=== TEST 9: Invariant 9 — accepted quote_version becomes immutable (expect ERROR on UPDATE) ==='
insert into quotes (id, project_id) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000c1');
insert into quote_versions (id, quote_id, version_number, subtotal, total, currency, created_by, accepted_at)
values ('00000000-0000-0000-0000-000000000f11', '00000000-0000-0000-0000-0000000000f1', 1, 1000, 1000, 'USD', '00000000-0000-0000-0000-000000000002', now());
update quote_versions set total = 2000 where id = '00000000-0000-0000-0000-000000000f11';

\echo ''
\echo '=== TEST 10: Invariant 11 — audit_logs is append-only even for a direct UPDATE attempt (expect ERROR) ==='
insert into audit_logs (actor_id, action, entity_type, entity_id) values ('00000000-0000-0000-0000-000000000001', 'ADMIN_APPROVED_PAYMENT', 'payments', '00000000-0000-0000-0000-0000000000e1');
update audit_logs set action = 'TAMPERED' where action = 'ADMIN_APPROVED_PAYMENT';

\echo ''
\echo '=== TEST 11: Invariant 2 — founder-tier grant WITHOUT approved_by is rejected (expect ERROR) ==='
insert into user_roles (user_id, role_id)
select '00000000-0000-0000-0000-000000000002', id from roles where key = 'founder';

\echo ''
\echo '=== TEST 12: Invariant 2 — founder-tier grant approved by someone who is NOT the owner is rejected (expect ERROR) ==='
insert into user_roles (user_id, role_id, approved_by)
select '00000000-0000-0000-0000-000000000002', id, '00000000-0000-0000-0000-000000000002' from roles where key = 'founder';

\echo ''
\echo '=== TEST 13 setup: a genuine non-superuser role (dalolx_dev is superuser and would silently bypass RLS, which would make this test worthless) ==='
insert into projects (id, organization_id, title, status, commercial_model, delivery_model)
values ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b1', 'Globex Internal Tool', 'submitted', 'fixed_project', 'build_and_handoff');

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated_test') then
    create role authenticated_test nologin;
  end if;
end $$;
grant usage on schema public to authenticated_test;
grant select, insert, update, delete on all tables in schema public to authenticated_test;
-- Mirrors Supabase's actual default: 'authenticated' gets broad table-level
-- grants and relies ENTIRELY on RLS to restrict rows — the same pattern this
-- schema assumes throughout.

\echo '=== TEST 13: RLS — org A member cannot see org B project (Invariant 3), enforced against a REAL non-superuser role ==='
set session authorization authenticated_test;
select set_config('app.current_user_id', '00000000-0000-0000-0000-000000000003', false);
select count(*) as orgA_member_sees_n_projects, array_agg(title) as titles from projects;
reset session authorization;

\echo ''
\echo '=== TEST 13b: same check as client B — should see exactly the mirror-image one project ==='
set session authorization authenticated_test;
select set_config('app.current_user_id', '00000000-0000-0000-0000-000000000004', false);
select count(*) as orgB_member_sees_n_projects, array_agg(title) as titles from projects;

\echo ''
\echo '=== TEST 13c: RLS on payments — client A must not see org B has zero payments visible to them either way, and must see their OWN org payment ==='
select count(*) as orgB_member_sees_n_payments from payments;  -- expect 0 — the one payment belongs to org A
select set_config('app.current_user_id', '00000000-0000-0000-0000-000000000003', false);
select count(*) as orgA_member_sees_n_payments from payments;  -- expect 1
reset session authorization;

\echo ''
\echo '=== TEST 14: fn_is_project_accessible() returns the CORRECT boolean per user (this part IS a true test of the policy logic, independent of the superuser-bypass caveat above) ==='
select
  fn_is_project_accessible('00000000-0000-0000-0000-0000000000c1') as clientA_sees_own_project_TRUE_expected,
  fn_is_project_accessible('00000000-0000-0000-0000-0000000000c2') as clientA_sees_orgB_project_FALSE_expected;
select set_config('app.current_user_id', '00000000-0000-0000-0000-000000000004', false);
select
  fn_is_project_accessible('00000000-0000-0000-0000-0000000000c1') as clientB_sees_orgA_project_FALSE_expected,
  fn_is_project_accessible('00000000-0000-0000-0000-0000000000c2') as clientB_sees_own_project_TRUE_expected;

\echo ''
\echo '=== ALL FUNCTIONAL TESTS EXECUTED — see output above for pass/fail per test ==='
