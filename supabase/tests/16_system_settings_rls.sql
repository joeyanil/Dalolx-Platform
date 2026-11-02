-- pgTAP test: system_settings RLS write policy (migration 0013), as the
-- REAL `authenticated` role — not the superuser this whole suite otherwise
-- runs as, which bypasses RLS entirely and would make every assertion below
-- pass regardless of whether the policy is even correct. This is exactly
-- what PATCH /api/system-settings/[key] (added this phase) depends on:
-- owner-only for is_sensitive=true, owner-OR-founder for everything else.
-- Promoted from an ad-hoc verification run during this phase's zero-trust
-- pass, not written blind — every assertion here was independently checked
-- against the real policy before being kept as a permanent regression test.
begin;
select plan(5);

insert into auth.users (id, email) values
  ('90000000-0000-0000-0000-000000000001', 'owner@test'),
  ('90000000-0000-0000-0000-000000000002', 'founder-only@test'),
  ('90000000-0000-0000-0000-000000000003', 'client@test');

select fn_grant_owner('90000000-0000-0000-0000-000000000001', null);

insert into user_roles (user_id, role_id, approved_by)
  select '90000000-0000-0000-0000-000000000002', id, '90000000-0000-0000-0000-000000000001' from roles where key = 'founder';
insert into user_roles (user_id, role_id)
  select '90000000-0000-0000-0000-000000000003', id from roles where key = 'client';

-- T1: a plain client cannot write a non-sensitive key.
set role authenticated;
set local app.current_user_id = '90000000-0000-0000-0000-000000000003';
update system_settings set value = '99' where key = 'default_deposit_percent';
reset role;
select is(
  (select value #>> '{}' from system_settings where key = 'default_deposit_percent'),
  '50',
  'a plain client cannot write a non-sensitive system_settings key'
);

-- T2: a founder (not owner) can write a non-sensitive key.
set role authenticated;
set local app.current_user_id = '90000000-0000-0000-0000-000000000002';
update system_settings set value = '55' where key = 'default_deposit_percent';
reset role;
select is(
  (select value #>> '{}' from system_settings where key = 'default_deposit_percent'),
  '55',
  'a founder (not owner) can write a non-sensitive system_settings key'
);

-- T3: a founder (not owner) cannot write an is_sensitive key.
set role authenticated;
set local app.current_user_id = '90000000-0000-0000-0000-000000000002';
update system_settings set value = '999' where key = 'rate_limit.login_attempts_per_15min';
reset role;
select is(
  (select value #>> '{}' from system_settings where key = 'rate_limit.login_attempts_per_15min'),
  '5',
  'a founder (not owner) cannot write an is_sensitive system_settings key'
);

-- T4: the owner can write a sensitive key even holding no founder role —
-- the exact case PATCH's is_sensitive branch depends on (fn_is_owner()
-- alone, independent of any RBAC role grant).
set role authenticated;
set local app.current_user_id = '90000000-0000-0000-0000-000000000001';
update system_settings set value = '7' where key = 'rate_limit.login_attempts_per_15min';
reset role;
select is(
  (select value #>> '{}' from system_settings where key = 'rate_limit.login_attempts_per_15min'),
  '7',
  'the owner can write an is_sensitive system_settings key with no founder role required'
);

-- T5: GET /api/system-settings's whole-endpoint gate (fn_is_founder_or_owner())
-- correctly excludes a plain client.
set role authenticated;
set local app.current_user_id = '90000000-0000-0000-0000-000000000003';
select is(
  (select fn_is_founder_or_owner()),
  false,
  'fn_is_founder_or_owner() is false for a plain client, backing GET''s route-level gate'
);
reset role;

select * from finish();
rollback;
