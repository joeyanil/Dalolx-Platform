-- pgTAP test: the per-IP daily ceiling the public /contact intake route reads
-- (migration 0037). NOT EXECUTED in the session that wrote it — that sandbox had no
-- Postgres binary; it mirrors the shape of 15_audit_retention_class.sql, which does run.
begin;
select plan(3);

select is(
  (select value #>> '{}' from system_settings where key = 'rate_limit.public_intake_per_day_per_ip'),
  '5',
  'rate_limit.public_intake_per_day_per_ip is seeded with a real default of 5'
);

select is(
  (select is_sensitive from system_settings where key = 'rate_limit.public_intake_per_day_per_ip'),
  false,
  'the intake ceiling is founder-adjustable (not owner-only), like the other per-day limits'
);

select is(
  (select count(*)::int from system_settings where key = 'rate_limit.public_intake_per_day_per_ip'),
  1,
  'seeded exactly once (the migration is idempotent)'
);

select * from finish();
rollback;
