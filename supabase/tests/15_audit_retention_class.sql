-- pgTAP test: audit_logs.retention_class (Master Spec §6.10, Invariant 1) and
-- the login-per-IP rate-limit setting (04_AUTH_SECURITY_SPEC.md §1/§7),
-- both added by migration 0030.
begin;
select plan(8);

insert into auth.users (id, email) values ('81000000-0000-0000-0000-000000000001','actor@test');

-- Default: an audit_logs insert with no retention_class specified lands as
-- 'operational' — every pre-existing writeAuditEvent() call site across every
-- other phase keeps working unchanged.
insert into audit_logs (actor_id, action, entity_type)
  values ('81000000-0000-0000-0000-000000000001', 'TEST_ACTION', 'test_entity');
select is(
  (select retention_class from audit_logs where action = 'TEST_ACTION'),
  'operational',
  'retention_class defaults to operational when not specified'
);

-- An explicit 'critical' value (what the ownership-transfer routes pass) is
-- accepted.
insert into audit_logs (actor_id, action, entity_type, retention_class)
  values ('81000000-0000-0000-0000-000000000001', 'OWNERSHIP_TRANSFERRED', 'system_owners', 'critical');
select is(
  (select retention_class from audit_logs where action = 'OWNERSHIP_TRANSFERRED'),
  'critical',
  'an explicit critical retention_class is accepted'
);

-- Each of the other three named classes is individually accepted too — not
-- just critical/operational.
select lives_ok(
  $$ insert into audit_logs (actor_id, action, entity_type, retention_class)
     values ('81000000-0000-0000-0000-000000000001', 'TEST_FINANCIAL', 'test_entity', 'financial') $$,
  'financial is an accepted retention_class value'
);
select lives_ok(
  $$ insert into audit_logs (actor_id, action, entity_type, retention_class)
     values ('81000000-0000-0000-0000-000000000001', 'TEST_SECURITY', 'test_entity', 'security') $$,
  'security is an accepted retention_class value'
);

-- The check constraint rejects anything outside the four-value enum — this
-- is what actually keeps the column meaningful rather than a free-text field.
select throws_ok(
  $$ insert into audit_logs (actor_id, action, entity_type, retention_class)
     values ('81000000-0000-0000-0000-000000000001', 'TEST_BAD', 'test_entity', 'not_a_real_class') $$,
  '23514',
  null,
  'an out-of-enum retention_class is rejected by the check constraint'
);

-- audit_logs stays append-only: trg_audit_log_readonly (0012) still fires
-- with the new column present, same as before this migration.
select throws_ok(
  $$ update audit_logs set retention_class = 'operational' where action = 'OWNERSHIP_TRANSFERRED' $$,
  null,
  null,
  'audit_logs remains append-only — UPDATE is still blocked with the new column present'
);

-- The new per-IP login rate-limit setting is seeded and marked sensitive,
-- same posture as every other rate_limit.* key (0014).
select is(
  (select value #>> '{}' from system_settings where key = 'rate_limit.login_attempts_per_15min_per_ip'),
  '20',
  'rate_limit.login_attempts_per_15min_per_ip is seeded with a real default'
);
select is(
  (select is_sensitive from system_settings where key = 'rate_limit.login_attempts_per_15min_per_ip'),
  true,
  'rate_limit.login_attempts_per_15min_per_ip is owner-only to change, like every other rate_limit.* key'
);

select * from finish();
rollback;
