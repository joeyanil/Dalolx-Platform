-- pgTAP test: audit_logs stays append-only for everyone EXCEPT the retention purge (migration 0067).
begin;
select plan(11);

insert into auth.users (id, email) values ('47000000-0000-0000-0000-000000000001', 'actor47@test');

insert into audit_logs (id, actor_id, action, entity_type, retention_class, created_at) values
  ('47000000-0000-0000-0000-0000000000a1', '47000000-0000-0000-0000-000000000001', 'OLD_OPERATIONAL',  't', 'operational', now() - interval '100 days'),
  ('47000000-0000-0000-0000-0000000000a2', '47000000-0000-0000-0000-000000000001', 'NEW_OPERATIONAL',  't', 'operational', now() - interval '10 days'),
  ('47000000-0000-0000-0000-0000000000a3', '47000000-0000-0000-0000-000000000001', 'OLD_SECURITY',     't', 'security',    now() - interval '120 days'),
  ('47000000-0000-0000-0000-0000000000a4', '47000000-0000-0000-0000-000000000001', 'OLD_FINANCIAL',    't', 'financial',   now() - interval '400 days'),
  ('47000000-0000-0000-0000-0000000000a5', '47000000-0000-0000-0000-000000000001', 'RECENT_FINANCIAL', 't', 'financial',   now() - interval '100 days'),
  ('47000000-0000-0000-0000-0000000000a6', '47000000-0000-0000-0000-000000000001', 'ANCIENT_CRITICAL', 't', 'critical',    now() - interval '900 days');
insert into security_events (id, user_id, event_type, created_at) values
  ('47000000-0000-0000-0000-0000000000b1', '47000000-0000-0000-0000-000000000001', 'old_signin',    now() - interval '100 days'),
  ('47000000-0000-0000-0000-0000000000b2', '47000000-0000-0000-0000-000000000001', 'recent_signin', now() - interval '5 days');

-- Without the purge function, nothing can delete or update.
select throws_ok($$delete from audit_logs where id = '47000000-0000-0000-0000-0000000000a1'$$, '23514', null, 'a plain DELETE is still refused');
select throws_ok($$update audit_logs set action = 'X' where id = '47000000-0000-0000-0000-0000000000a1'$$, '23514', null, 'UPDATE is still refused');

-- The window arguments are validated.
select throws_ok($$select fn_purge_expired_audit_logs(1, 365)$$, '22023', null, 'a retention window under 7 days is rejected');

select is(fn_purge_expired_audit_logs(), '{"audit_logs_deleted": 3, "security_events_deleted": 1}'::jsonb, 'purge removes old operational, security and long-expired financial rows, plus old security events');

select is((select count(*)::int from audit_logs where id::text like '47000000%'), 3, 'three audit rows remain');
select ok(exists (select 1 from audit_logs where action = 'NEW_OPERATIONAL'),  'a recent operational row is kept');
select ok(exists (select 1 from audit_logs where action = 'RECENT_FINANCIAL'), 'a financial row inside 365 days is kept');
select ok(exists (select 1 from audit_logs where action = 'ANCIENT_CRITICAL'), 'a critical row is kept forever');
select ok(exists (select 1 from security_events where event_type = 'recent_signin'), 'a recent security event is kept');

-- The exception does not leak: after the purge, deleting is refused again, and only the server role may call it.
select throws_ok($$delete from audit_logs where id = '47000000-0000-0000-0000-0000000000a2'$$, '23514', null, 'DELETE is refused again after the purge finishes');
select ok(
  not has_function_privilege('anon', 'fn_purge_expired_audit_logs(int,int)', 'execute')
  and not has_function_privilege('authenticated', 'fn_purge_expired_audit_logs(int,int)', 'execute')
  and has_function_privilege('service_role', 'fn_purge_expired_audit_logs(int,int)', 'execute'),
  'only service_role can run the purge'
);

select * from finish();
rollback;
