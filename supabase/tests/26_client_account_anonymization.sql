-- pgTAP test: account deletion request (Phase 10, migration 0040) — 12_TESTING_ACCEPTANCE_SPEC.md §2.10.
--   Given a client requests account deletion
--   Then personal profile data is anonymized/deleted where possible
--    and financial, contractual, dispute and audit records tied to that account's organization are RETAINED
--    and the account cannot log in again  (route/GoTrue layer — vitest; the DB half is the anonymization)
--    and the deletion request itself is captured in the audit trail  (route layer — vitest)
begin;
select plan(20);

insert into auth.users (id, email) values
  ('26000000-0000-0000-0000-000000000001', 'client@test'),
  ('26000000-0000-0000-0000-000000000002', 'engineer@test'),
  ('26000000-0000-0000-0000-000000000003', 'other-client@test');
insert into profiles (id, full_name, display_name, avatar_url, phone) values
  ('26000000-0000-0000-0000-000000000001', 'Real Name', 'Rn', 'https://x/a.png', '+251911000000'),
  ('26000000-0000-0000-0000-000000000002', 'Eng Name', 'En', null, '+251922000000'),
  ('26000000-0000-0000-0000-000000000003', 'Other Client', null, null, '+251933000000')
  on conflict (id) do update set full_name = excluded.full_name, display_name = excluded.display_name,
    avatar_url = excluded.avatar_url, phone = excluded.phone;
insert into user_roles (user_id, role_id) select '26000000-0000-0000-0000-000000000002', id from roles where key = 'engineer';

insert into organizations (id, name, kind) values ('26000000-0000-0000-0000-0000000000a1', 'Org', 'client');
insert into organization_members (organization_id, user_id, org_role) values
  ('26000000-0000-0000-0000-0000000000a1', '26000000-0000-0000-0000-000000000001', 'org_admin');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('26000000-0000-0000-0000-0000000000c1', '26000000-0000-0000-0000-0000000000a1', 'P', 'in_progress', 'fixed_project', 'build_and_handoff');
insert into invoices (id, project_id, amount, currency) values
  ('26000000-0000-0000-0000-0000000000ad', '26000000-0000-0000-0000-0000000000c1', 100, 'USD');
insert into payments (id, organization_id, amount, currency, method, status, submitted_by) values
  ('26000000-0000-0000-0000-0000000000a9', '26000000-0000-0000-0000-0000000000a1', 100, 'USD', 'cbe', 'verified', '26000000-0000-0000-0000-000000000001');
insert into disputes (project_id, opened_by, reason) values
  ('26000000-0000-0000-0000-0000000000c1', '26000000-0000-0000-0000-000000000001', 'a dispute');
insert into audit_logs (actor_id, action, entity_type, entity_id, retention_class) values
  ('26000000-0000-0000-0000-000000000001', 'PAYMENT_SUBMITTED', 'payments', '26000000-0000-0000-0000-0000000000a9', 'financial');
insert into notification_preferences (user_id, event_type, channel, enabled) values
  ('26000000-0000-0000-0000-000000000001', 't', 'email', true),
  ('26000000-0000-0000-0000-000000000003', 't', 'email', true);

select lives_ok($$ select fn_anonymize_client_account('26000000-0000-0000-0000-000000000001', '26000000-0000-0000-0000-000000000001') $$,
  'a client account can be anonymized');

-- ---- personal data gone ----------------------------------------------------------------------
select is((select full_name from profiles where id = '26000000-0000-0000-0000-000000000001'), 'Deleted user', 'full name is replaced');
select is((select phone from profiles where id = '26000000-0000-0000-0000-000000000001'), null, 'phone is removed');
select is((select avatar_url from profiles where id = '26000000-0000-0000-0000-000000000001'), null, 'avatar is removed');
select is((select display_name from profiles where id = '26000000-0000-0000-0000-000000000001'), null, 'display name is removed');
select isnt((select anonymized_at from profiles where id = '26000000-0000-0000-0000-000000000001'), null, 'anonymized_at records when');
select is((select count(*)::int from notification_preferences where user_id = '26000000-0000-0000-0000-000000000001'), 0, 'personal notification preferences are deleted');

-- ---- retained records ------------------------------------------------------------------------
select is((select count(*)::int from payments where id = '26000000-0000-0000-0000-0000000000a9' and submitted_by = '26000000-0000-0000-0000-000000000001'), 1,
  'the FINANCIAL record is retained and still attributed to the (now anonymous) user id');
select is((select count(*)::int from invoices where id = '26000000-0000-0000-0000-0000000000ad'), 1, 'the invoice is retained');
select is((select count(*)::int from disputes where opened_by = '26000000-0000-0000-0000-000000000001'), 1, 'the DISPUTE record is retained');
select is((select count(*)::int from audit_logs where actor_id = '26000000-0000-0000-0000-000000000001' and action = 'PAYMENT_SUBMITTED'), 1,
  'the AUDIT trail is retained (Invariant 11: append-only, never rewritten)');
select is((select count(*)::int from organization_members where user_id = '26000000-0000-0000-0000-000000000001'), 1,
  'organization membership history is retained');
select is((select count(*)::int from security_events where user_id = '26000000-0000-0000-0000-000000000001' and event_type = 'account_anonymized'), 1,
  'the anonymization itself is recorded in security_events');

-- ---- scope & safety --------------------------------------------------------------------------
select is((select count(*)::int from notification_preferences where user_id = '26000000-0000-0000-0000-000000000003'), 1,
  'another user''s data is untouched');
select throws_ok($$ select fn_anonymize_client_account('26000000-0000-0000-0000-000000000002', '26000000-0000-0000-0000-000000000002') $$,
  '42501', null, 'a TEAM account can never be anonymized through the client deletion path');
select is((select full_name from profiles where id = '26000000-0000-0000-0000-000000000002'), 'Eng Name', 'and the refused team profile is unchanged');
select throws_ok($$ select fn_anonymize_client_account('26000000-0000-0000-0000-0000000000ff', '26000000-0000-0000-0000-000000000001') $$,
  'P0002', null, 'an unknown user id is rejected');

-- idempotent retry: no-op, timestamp unchanged
create temp table t0 as select anonymized_at a from profiles where id = '26000000-0000-0000-0000-000000000001';
select lives_ok($$ select fn_anonymize_client_account('26000000-0000-0000-0000-000000000001', '26000000-0000-0000-0000-000000000001') $$,
  'a retry on an already-anonymized account is a harmless no-op (the route is safely re-runnable)');
select is((select anonymized_at from profiles where id = '26000000-0000-0000-0000-000000000001'), (select a from t0),
  'the retry did not move anonymized_at (nothing was re-processed)');
-- and the real authenticated role cannot call it directly (0038)
set local role authenticated;
select throws_ok($$ select fn_anonymize_client_account('26000000-0000-0000-0000-000000000003', '26000000-0000-0000-0000-000000000003') $$,
  '42501', null, 'a logged-in user cannot call the anonymizer directly — only the server route can');
reset role;

select * from finish();
rollback;
