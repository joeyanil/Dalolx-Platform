-- pgTAP test (Phase 10): migrations 0042 and 0043.
--   F-14  Invariants 4 & 14 — payment verification/rejection and refunds enforce WHO the actor is in the DB
--   Inv 14 — opening a dispute never creates a refund; exactly one function can ever write `refunds`
--   F-15  Invariants 9 & 13 — once a quote is accepted the project's milestone scope is locked for EVERY caller
begin;
select plan(34);

-- ---- fixture ----------------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('28000000-0000-0000-0000-000000000001', 'founder@test'),
  ('28000000-0000-0000-0000-000000000002', 'client@test'),
  ('28000000-0000-0000-0000-000000000003', 'engineer@test');
select fn_grant_owner('28000000-0000-0000-0000-000000000001', null);
insert into user_roles (user_id, role_id, approved_by)
  select '28000000-0000-0000-0000-000000000001', id, '28000000-0000-0000-0000-000000000001' from roles where key = 'founder';
insert into user_roles (user_id, role_id) select '28000000-0000-0000-0000-000000000003', id from roles where key = 'engineer';
insert into organizations (id, name, kind) values ('28000000-0000-0000-0000-0000000000a1', 'Org', 'client');
insert into organization_members (organization_id, user_id, org_role) values
  ('28000000-0000-0000-0000-0000000000a1', '28000000-0000-0000-0000-000000000002', 'org_admin');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('28000000-0000-0000-0000-0000000000c1', '28000000-0000-0000-0000-0000000000a1', 'Accepted', 'under_review', 'fixed_project', 'build_and_handoff'),
  ('28000000-0000-0000-0000-0000000000c2', '28000000-0000-0000-0000-0000000000a1', 'Draft', 'under_review', 'fixed_project', 'build_and_handoff');
insert into payments (id, organization_id, amount, currency, method, status, submitted_by) values
  ('28000000-0000-0000-0000-0000000000a1', '28000000-0000-0000-0000-0000000000a1', 500, 'USD', 'cbe', 'submitted', '28000000-0000-0000-0000-000000000002'),
  ('28000000-0000-0000-0000-0000000000a2', '28000000-0000-0000-0000-0000000000a1', 500, 'USD', 'cbe', 'submitted', '28000000-0000-0000-0000-000000000002');

-- ---- F-14: verify -----------------------------------------------------------------------------
select throws_ok($$ select fn_verify_payment('28000000-0000-0000-0000-0000000000a1', '28000000-0000-0000-0000-000000000003') $$,
  '42501', null, 'an ENGINEER cannot verify a payment (Invariant 4)');
select throws_ok($$ select fn_verify_payment('28000000-0000-0000-0000-0000000000a1', '28000000-0000-0000-0000-000000000002') $$,
  '42501', null, 'the paying CLIENT cannot verify their own payment');
select throws_ok($$ select fn_verify_payment('28000000-0000-0000-0000-0000000000a1', '28000000-0000-0000-0000-0000000000ff') $$,
  '42501', null, 'an unknown user id cannot verify a payment');
select is((select status from payments where id = '28000000-0000-0000-0000-0000000000a1'), 'submitted', 'after those refusals the payment is still submitted');
select lives_ok($$ select fn_verify_payment('28000000-0000-0000-0000-0000000000a1', '28000000-0000-0000-0000-000000000001') $$,
  'positive control: the founder CAN verify');
select is((select status from payments where id = '28000000-0000-0000-0000-0000000000a1'), 'verified', 'and it is verified');

-- ---- F-14: reject -----------------------------------------------------------------------------
select throws_ok($$ select fn_reject_payment('28000000-0000-0000-0000-0000000000a2', '28000000-0000-0000-0000-000000000003', 'nope') $$,
  '42501', null, 'an ENGINEER cannot reject a payment');
select throws_ok($$ select fn_reject_payment('28000000-0000-0000-0000-0000000000a2', '28000000-0000-0000-0000-000000000002', 'nope') $$,
  '42501', null, 'the CLIENT cannot reject a payment');
select lives_ok($$ select fn_reject_payment('28000000-0000-0000-0000-0000000000a2', '28000000-0000-0000-0000-000000000001', 'illegible') $$,
  'positive control: the founder CAN reject');

-- ---- F-14 / Inv 14: refund approver -----------------------------------------------------------
select throws_ok($$ select fn_issue_refund('28000000-0000-0000-0000-0000000000a1', 100, 'r', '28000000-0000-0000-0000-000000000003') $$,
  '42501', null, 'Invariant 14: an ENGINEER cannot be the approver of a refund');
select throws_ok($$ select fn_issue_refund('28000000-0000-0000-0000-0000000000a1', 100, 'r', '28000000-0000-0000-0000-000000000002') $$,
  '42501', null, 'Invariant 14: the CLIENT cannot approve a refund of their own payment');
select is((select count(*)::int from refunds), 0, 'no refund exists after those refusals');

-- Inv 14: opening a dispute must not create a refund (checked BEFORE the founder's explicit refund below)
insert into disputes (project_id, opened_by, reason) values
  ('28000000-0000-0000-0000-0000000000c1', '28000000-0000-0000-0000-000000000002', 'unhappy with delivery');
select is((select count(*)::int from refunds), 0, 'Invariant 14: opening a dispute created NO refund');
select is_empty(
  $$ select t.tgname from pg_trigger t join pg_proc p on p.oid = t.tgfoid
     where t.tgrelid = 'disputes'::regclass and not t.tgisinternal and p.prosrc ~* 'refunds' $$,
  'Invariant 14: no trigger on disputes touches refunds');
select is_empty(
  $$ select proname from pg_proc where pronamespace = 'public'::regnamespace
       and prosrc ~* 'insert\s+into\s+(public\.)?refunds' and proname <> 'fn_issue_refund' $$,
  'Invariant 14: fn_issue_refund is the ONLY function in the schema that writes refunds');

select lives_ok($$ select fn_issue_refund('28000000-0000-0000-0000-0000000000a1', 100, 'goodwill', '28000000-0000-0000-0000-000000000001') $$,
  'positive control: the founder CAN approve a refund');
select is((select approved_by from refunds limit 1), '28000000-0000-0000-0000-000000000001'::uuid, 'and approved_by records that founder');

-- ---- F-15: scope lock -------------------------------------------------------------------------
insert into milestones (id, project_id, title, amount, sequence) values
  ('28000000-0000-0000-0000-0000000000f1', '28000000-0000-0000-0000-0000000000c1', 'M1', 250, 1),
  ('28000000-0000-0000-0000-0000000000f2', '28000000-0000-0000-0000-0000000000c1', 'M2', 250, 2),
  ('28000000-0000-0000-0000-0000000000f3', '28000000-0000-0000-0000-0000000000c2', 'Draft M', 100, 1);
insert into invoices (id, project_id, amount, currency) values ('28000000-0000-0000-0000-0000000000ad', '28000000-0000-0000-0000-0000000000c1', 500, 'USD');
insert into contracts (id, project_id) values ('28000000-0000-0000-0000-0000000000e1', '28000000-0000-0000-0000-0000000000c1');
insert into quotes (id, project_id) values ('28000000-0000-0000-0000-0000000000d1', '28000000-0000-0000-0000-0000000000c1');
insert into quote_versions (id, quote_id, version_number, subtotal, total, currency, deposit_percent, created_by) values
  ('28000000-0000-0000-0000-000000000d11', '28000000-0000-0000-0000-0000000000d1', 1, 1000, 1000, 'USD', 50, '28000000-0000-0000-0000-000000000003');
select fn_send_quote('28000000-0000-0000-0000-000000000d11', '28000000-0000-0000-0000-000000000003');
select fn_respond_to_quote('28000000-0000-0000-0000-000000000d11', '28000000-0000-0000-0000-000000000002', 'accept');

select is_empty(
  $$ select tablename || '.' || policyname from pg_policies
     where tablename in ('milestones', 'invoices', 'contracts', 'quotes') and cmd in ('INSERT', 'DELETE', 'ALL') $$,
  'F-15: no INSERT/DELETE/ALL policy remains on milestones, invoices, contracts or quotes (writes are server-only)');

-- (a) the real authenticated ENGINEER, through RLS, exactly as PostgREST would run it
set session authorization authenticated;
select set_config('app.current_user_id', '28000000-0000-0000-0000-000000000003', false);
-- (BEFORE-row triggers run before RLS WITH CHECK, so the trigger's 23514 can win over RLS's 42501 — either way it is refused.)
select throws_ok($$ insert into milestones (project_id, title, amount, sequence) values ('28000000-0000-0000-0000-0000000000c1', 'EXTRA', 5000, 3) $$,
  null, null, 'F-15: a team member cannot add a milestone to an accepted project');
select lives_ok($$ delete from milestones where id = '28000000-0000-0000-0000-0000000000f2' $$, 'F-15: the DELETE statement itself does not error...');
select throws_ok($$ insert into invoices (project_id, amount, currency) values ('28000000-0000-0000-0000-0000000000c1', 1, 'USD') $$,
  '42501', null, 'F-15: a team member cannot create an invoice directly');
select cmp_ok((select count(*)::int from milestones where project_id = '28000000-0000-0000-0000-0000000000c1'), '=', 2,
  '...but deleted nothing: both accepted milestones remain — and the (unassigned) team member can still READ them');
select cmp_ok((select count(*)::int from invoices where id = '28000000-0000-0000-0000-0000000000ad'), '=', 1, 'regression guard: an unassigned team member can still READ invoices');
select cmp_ok((select count(*)::int from contracts where id = '28000000-0000-0000-0000-0000000000e1'), '=', 1, 'regression guard: ...contracts');
select cmp_ok((select count(*)::int from quotes where id = '28000000-0000-0000-0000-0000000000d1'), '=', 1, 'regression guard: ...quotes');
reset session authorization;

-- (b) the SERVICE ROLE (admin client — RLS does not apply; this is what POST /api/quotes uses)
set session authorization service_role;
select throws_ok($$ insert into milestones (project_id, title, amount, sequence) values ('28000000-0000-0000-0000-0000000000c1', 'EXTRA', 5000, 3) $$,
  '23514', null, 'Invariant 13: even the admin path cannot add a milestone to an accepted project');
select throws_ok($$ delete from milestones where project_id = '28000000-0000-0000-0000-0000000000c1' $$,
  '23514', null, 'even the admin path cannot wipe an accepted project''s milestones (the POST /api/quotes replace)');
select throws_ok($$ update milestones set amount = 9000 where id = '28000000-0000-0000-0000-0000000000f1' $$,
  '23514', null, 'Invariant 9: even the admin path cannot change an accepted milestone amount');
select lives_ok($$ update milestones set client_response = 'approved', reminders_sent = 1 where id = '28000000-0000-0000-0000-0000000000f1' $$,
  'the delivery workflow still works: non-financial columns stay writable after acceptance');

-- change-request escape hatch: only a genuinely APPROVED request for THIS project opens the lock
reset session authorization;
insert into change_requests (id, project_id, requested_by, description, status) values
  ('28000000-0000-0000-0000-0000000000b1', '28000000-0000-0000-0000-0000000000c1', '28000000-0000-0000-0000-000000000002', 'pending one', 'pending'),
  ('28000000-0000-0000-0000-0000000000b2', '28000000-0000-0000-0000-0000000000c2', '28000000-0000-0000-0000-000000000002', 'other project', 'approved'),
  ('28000000-0000-0000-0000-0000000000b3', '28000000-0000-0000-0000-0000000000c1', '28000000-0000-0000-0000-000000000002', 'approved one', 'approved');
set session authorization service_role;
select set_config('app.approved_change_request_id', '28000000-0000-0000-0000-0000000000b1', false);
select throws_ok($$ insert into milestones (project_id, title, amount, sequence) values ('28000000-0000-0000-0000-0000000000c1', 'X', 10, 3) $$,
  '23514', null, 'naming a PENDING change request does not unlock the scope');
select set_config('app.approved_change_request_id', '28000000-0000-0000-0000-0000000000b2', false);
select throws_ok($$ insert into milestones (project_id, title, amount, sequence) values ('28000000-0000-0000-0000-0000000000c1', 'X', 10, 3) $$,
  '23514', null, 'an approved change request for a DIFFERENT project does not unlock it either');
select set_config('app.approved_change_request_id', '28000000-0000-0000-0000-0000000000b3', false);
select lives_ok($$ insert into milestones (project_id, title, amount, sequence) values ('28000000-0000-0000-0000-0000000000c1', 'Approved addition', 10, 3) $$,
  'an APPROVED change request for this very project does unlock it (Invariant 13''s one legitimate path)');
select set_config('app.approved_change_request_id', '', false);

-- (c) a project with NO accepted quote is still freely editable (drafting must keep working)
select lives_ok($$ update milestones set amount = 150 where id = '28000000-0000-0000-0000-0000000000f3' $$, 'an un-accepted (draft) project''s milestones can still be edited');
select lives_ok($$ delete from milestones where id = '28000000-0000-0000-0000-0000000000f3' $$, 'and replaced, as POST /api/quotes does pre-acceptance');
reset session authorization;

select * from finish();
rollback;
