-- pgTAP test: quote immutability, contract immutability, audit immutability
-- (Invariants 9, 10, 11), and the corresponding direct-write bypasses on
-- quote_versions/contract_versions (Blocker 1).
begin;
select plan(8);

insert into auth.users (id, email) values ('50000000-0000-0000-0000-000000000001','engineer@test');
insert into organizations (id, name, kind) values ('50000000-0000-0000-0000-0000000000a1','Org','client');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model)
  values ('50000000-0000-0000-0000-0000000000b1','50000000-0000-0000-0000-0000000000a1','P','submitted','fixed_project','build_and_handoff');

-- Quote immutability
insert into quotes (id, project_id) values ('50000000-0000-0000-0000-0000000000c1','50000000-0000-0000-0000-0000000000b1');
insert into quote_versions (id, quote_id, version_number, subtotal, total, currency, created_by, accepted_at)
  values ('50000000-0000-0000-0000-000000000c11','50000000-0000-0000-0000-0000000000c1', 1, 1000, 1000, 'USD', '50000000-0000-0000-0000-000000000001', now());
select throws_like(
  $$ update quote_versions set total = 2000 where id = '50000000-0000-0000-0000-000000000c11' $$,
  '%immutable%',
  'an accepted quote_version cannot be updated (Invariant 9)'
);

insert into quote_versions (id, quote_id, version_number, subtotal, total, currency, created_by)
  values ('50000000-0000-0000-0000-000000000c12','50000000-0000-0000-0000-0000000000c1', 2, 500, 500, 'USD', '50000000-0000-0000-0000-000000000001');
set session authorization authenticated;
select set_config('app.current_user_id', '50000000-0000-0000-0000-000000000001', false);
select throws_like(
  $$ update quote_versions set accepted_at = now() where id = '50000000-0000-0000-0000-000000000c12' $$,
  '%permission denied%',
  'BLOCKER 1 REGRESSION: direct write of quote_versions.accepted_at is rejected'
);
reset session authorization;

-- Contract immutability
insert into contracts (id, project_id) values ('50000000-0000-0000-0000-0000000000d1','50000000-0000-0000-0000-0000000000b1');
insert into contract_versions (id, contract_id, version_number, document_hash, state, accepted_at)
  values ('50000000-0000-0000-0000-000000000d11','50000000-0000-0000-0000-0000000000d1', 1, 'hash1', 'accepted', now());
select throws_like(
  $$ update contract_versions set state = 'draft' where id = '50000000-0000-0000-0000-000000000d11' $$,
  '%immutable%',
  'an accepted contract_version cannot be updated (Invariant 10)'
);

insert into contract_versions (id, contract_id, version_number, document_hash, state)
  values ('50000000-0000-0000-0000-000000000d12','50000000-0000-0000-0000-0000000000d1', 2, 'hash2', 'draft');
set session authorization authenticated;
select set_config('app.current_user_id', '50000000-0000-0000-0000-000000000001', false);
select throws_like(
  $$ update contract_versions set state = 'accepted', accepted_at = now(), accepted_by = '50000000-0000-0000-0000-000000000001' where id = '50000000-0000-0000-0000-000000000d12' $$,
  '%permission denied%',
  'BLOCKER 1 REGRESSION: direct write of contract_versions.state/accepted_at/accepted_by is rejected'
);
reset session authorization;

-- Audit immutability (Invariant 11)
insert into audit_logs (actor_id, action, entity_type, entity_id)
  values ('50000000-0000-0000-0000-000000000001','ADMIN_APPROVED_PAYMENT','payments','50000000-0000-0000-0000-0000000000e1');
select throws_like(
  $$ update audit_logs set action = 'TAMPERED' where action = 'ADMIN_APPROVED_PAYMENT' $$,
  '%append-only%',
  'audit_logs cannot be updated, by any role, ever (Invariant 11)'
);
select throws_like(
  $$ delete from audit_logs where action = 'ADMIN_APPROVED_PAYMENT' $$,
  '%append-only%',
  'audit_logs cannot be deleted, by any role, ever'
);

-- Structural check: all immutability triggers still exist (catches a future
-- migration silently dropping one, independent of behavioral coverage above)
select is(
  (select count(*)::int from pg_trigger where tgname in (
    'trg_lock_verified_payment','trg_lock_accepted_quote_version',
    'trg_lock_accepted_contract_version','trg_audit_log_readonly'
  )),
  4,
  'all four immutability triggers exist'
);
select is(
  (select count(*)::int from pg_trigger where tgname = 'trg_prevent_overallocation'),
  1,
  'the over-allocation guard trigger exists'
);

select * from finish();
rollback;
