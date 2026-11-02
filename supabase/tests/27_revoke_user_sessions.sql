-- pgTAP test: session revocation (Phase 10, migration 0041, finding F-13; §2.9 / 04 §7).
begin;
select plan(8);

insert into auth.users (id, email) values
  ('27000000-0000-0000-0000-000000000001', 'target@test'),
  ('27000000-0000-0000-0000-000000000002', 'bystander@test');
insert into auth.sessions (id, user_id) values
  ('27000000-0000-0000-0000-0000000000a1', '27000000-0000-0000-0000-000000000001'),
  ('27000000-0000-0000-0000-0000000000a2', '27000000-0000-0000-0000-000000000001'),
  ('27000000-0000-0000-0000-0000000000b1', '27000000-0000-0000-0000-000000000002');
insert into auth.refresh_tokens (token, user_id, revoked, session_id) values
  ('t1', '27000000-0000-0000-0000-000000000001', false, '27000000-0000-0000-0000-0000000000a1'),
  ('t2', '27000000-0000-0000-0000-000000000001', false, '27000000-0000-0000-0000-0000000000a2'),
  ('t3', '27000000-0000-0000-0000-000000000002', false, '27000000-0000-0000-0000-0000000000b1');

select is(fn_revoke_user_sessions('27000000-0000-0000-0000-000000000001'), 2, 'reports how many sessions it revoked (both devices)');
select is((select count(*)::int from auth.sessions where user_id = '27000000-0000-0000-0000-000000000001'), 0, 'every session of the target is gone');
select is((select count(*)::int from auth.refresh_tokens where user_id = '27000000-0000-0000-0000-000000000001'), 0, 'and so is every refresh token (no silent re-login)');
select is((select count(*)::int from auth.sessions where user_id = '27000000-0000-0000-0000-000000000002'), 1, 'another user''s session is untouched');
select is((select count(*)::int from auth.refresh_tokens where user_id = '27000000-0000-0000-0000-000000000002'), 1, 'another user''s refresh token is untouched');
select is(fn_revoke_user_sessions('27000000-0000-0000-0000-000000000001'), 0, 'idempotent: revoking again is a harmless no-op returning 0');
select is(fn_revoke_user_sessions('27000000-0000-0000-0000-0000000000ff'), 0, 'an unknown user id is a no-op, not an error');
set local role authenticated;
select throws_ok($$ select fn_revoke_user_sessions('27000000-0000-0000-0000-000000000002') $$, '42501', null,
  'a logged-in user cannot revoke anyone''s sessions (incl. as a denial-of-service on another user) — server only');
reset role;

select * from finish();
rollback;
