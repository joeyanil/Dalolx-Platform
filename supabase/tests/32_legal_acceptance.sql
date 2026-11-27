-- pgTAP: legal-document versioning + acceptance recording (Phase 11, migration 0048; Master Spec §15.2).
begin;
select plan(43);
-- Migration 0065 seeds unpublished STARTER drafts at version 2; this test builds its own version history, so start from the v1 placeholders.
delete from site_content where version >= 2 and published_at is null;

insert into auth.users (id, email) values
  ('32000000-0000-0000-0000-000000000001','alice@test'),
  ('32000000-0000-0000-0000-000000000002','bob@test');
insert into auth.users (id, email) values ('32000000-0000-0000-0000-000000000003','owner@test');
insert into system_owners (user_id, bootstrap) values ('32000000-0000-0000-0000-000000000003', true);
insert into organizations (id, name, kind) values ('32000000-0000-0000-0000-0000000000a1','O','client');
insert into organization_members (organization_id, user_id, org_role) values ('32000000-0000-0000-0000-0000000000a1','32000000-0000-0000-0000-000000000001','org_admin');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model)
  values ('32000000-0000-0000-0000-0000000000b1','32000000-0000-0000-0000-0000000000a1','P','under_review','fixed_project','build_and_handoff');

-- ================= placeholders =================
select is((select count(*)::int from site_content where version = 1 and content like '[PENDING — LEGAL]%' and published_at is null
            and key in ('terms_of_service','privacy_policy','service_agreement','payment_terms','refund_cancellation_policy',
                        'scope_change_policy','ip_ownership_terms','acceptable_use_policy','cybersecurity_testing_terms','managed_service_terms')),
          10, 'all ten legal documents exist as hidden, versioned [PENDING — LEGAL] placeholders (v1, unpublished)');
select is((select count(*)::int from fn_pending_legal_acceptances('32000000-0000-0000-0000-000000000001')), 0,
  'while only unpublished placeholders exist, nobody is required to accept anything (sign-up still works)');
select throws_ok($$ select fn_record_legal_acceptance('32000000-0000-0000-0000-000000000001','terms_of_service',1,'signup') $$, '23514', null,
  'an unpublished placeholder cannot be accepted');
select throws_ok($$ select fn_record_legal_acceptance('32000000-0000-0000-0000-000000000001','terms_of_service',99,'signup') $$, '23514', null,
  'a version that does not exist cannot be accepted');

-- ================= first publication =================
insert into site_content (key, version, content, published_at) values ('terms_of_service', 2, 'Terms v2', now()), ('privacy_policy', 2, 'Privacy v2', now());
select is((select count(*)::int from fn_pending_legal_acceptances('32000000-0000-0000-0000-000000000001')), 2,
  'once Terms and Privacy are published, a user who never accepted must accept both');
select is((select document_version from fn_pending_legal_acceptances('32000000-0000-0000-0000-000000000001') where document_key = 'terms_of_service'), 2,
  'and is asked for the published version, never the hidden v1 placeholder');

select is(fn_record_legal_acceptance('32000000-0000-0000-0000-000000000001','terms_of_service',2,'signup'), true, 'recording acceptance writes a row');
select is(fn_record_legal_acceptance('32000000-0000-0000-0000-000000000001','terms_of_service',2,'signup'), false, 'a repeat is a no-op (users never re-accept an unchanged document)');
select is((select count(*)::int from legal_acceptances where user_id = '32000000-0000-0000-0000-000000000001' and document_key = 'terms_of_service'), 1, 'still exactly one record');
select fn_record_legal_acceptance('32000000-0000-0000-0000-000000000001','privacy_policy',2,'signup');
select is((select count(*)::int from fn_pending_legal_acceptances('32000000-0000-0000-0000-000000000001')), 0, 'after accepting both, nothing is pending');
select is((select count(*)::int from fn_pending_legal_acceptances('32000000-0000-0000-0000-000000000002')), 2, 'another user is unaffected: still pending');

-- the record carries everything §15.2 asks for
select ok((select accepted_at is not null and user_id is not null and document_key = 'terms_of_service' and document_version = 2
                  and event = 'signup' and project_id is null
             from legal_acceptances where user_id = '32000000-0000-0000-0000-000000000001' and document_key = 'terms_of_service'),
          'a record holds document name, exact version, timestamp, user, event and (here, no) project');

-- ================= changes: only MATERIAL ones need re-acceptance =================
insert into site_content (key, version, content, published_at, material_change) values ('terms_of_service', 3, 'Terms v3 (typo fix)', now(), false);
select is((select count(*)::int from fn_pending_legal_acceptances('32000000-0000-0000-0000-000000000001')), 0, 'a non-material change does not ask existing users again');

insert into site_content (key, version, content, published_at, material_change) values ('terms_of_service', 4, 'Terms v4 (new refund rules)', now(), true);
select is((select document_version from fn_pending_legal_acceptances('32000000-0000-0000-0000-000000000001') where document_key = 'terms_of_service'), 4,
  'a MATERIAL change asks existing users to accept the new latest version');
select is((select count(*)::int from fn_pending_legal_acceptances('32000000-0000-0000-0000-000000000001')), 1, 'and only for the document that changed');

insert into site_content (key, version, content, published_at, material_change) values ('terms_of_service', 5, 'Terms v5 (draft, material)', null, true);
select is((select document_version from fn_pending_legal_acceptances('32000000-0000-0000-0000-000000000001') where document_key = 'terms_of_service'), 4,
  'an unpublished draft never counts, even if marked material');

select fn_record_legal_acceptance('32000000-0000-0000-0000-000000000001','terms_of_service',4,'reacceptance');
select is((select count(*)::int from fn_pending_legal_acceptances('32000000-0000-0000-0000-000000000001')), 0, 'after re-accepting v4, nothing is pending');

insert into site_content (key, version, content, published_at, material_change) values ('terms_of_service', 6, 'Terms v6 (small)', now(), false);
select is((select count(*)::int from fn_pending_legal_acceptances('32000000-0000-0000-0000-000000000001')), 0, 'a later non-material version still does not re-ask');
select is((select count(*)::int from fn_pending_legal_acceptances('32000000-0000-0000-0000-000000000002')), 2, 'a user who never accepted anything is still just asked once, for the latest');
select is((select document_version from fn_pending_legal_acceptances('32000000-0000-0000-0000-000000000002') where document_key = 'terms_of_service'), 6, 'the latest published version (6)');

-- ================= published versions are immutable =================
select throws_ok($$ update site_content set content = 'quietly rewritten' where key = 'terms_of_service' and version = 4 $$, '23514', null,
  'the text of a published version cannot be edited after the fact');
select throws_ok($$ update site_content set material_change = false where key = 'terms_of_service' and version = 4 $$, '23514', null,
  'nor can its material flag be flipped to dodge re-acceptance');
select throws_ok($$ delete from site_content where key = 'terms_of_service' and version = 4 $$, '23514', null, 'nor can it be deleted');
select lives_ok($$ update site_content set content = 'Terms v5 draft, edited' where key = 'terms_of_service' and version = 5 $$, 'an unpublished draft can still be edited');
select lives_ok($$ update site_content set published_at = now() where key = 'terms_of_service' and version = 5 $$, 'and then published');
select throws_ok($$ update site_content set content = 'x' where key = 'terms_of_service' and version = 5 $$, '23514', null, 'after which it is frozen too');

-- ================= acceptance records are append-only evidence =================
select throws_ok($$ update legal_acceptances set document_version = 2 where user_id = '32000000-0000-0000-0000-000000000001' $$, '23514', null, 'an acceptance cannot be altered');
select throws_ok($$ delete from legal_acceptances where user_id = '32000000-0000-0000-0000-000000000001' $$, '23514', null, 'or deleted');

-- ================= project agreement: recorded atomically with the contract acceptance =================
insert into site_content (key, version, content, published_at) values
  ('payment_terms', 2, 'Payment v2', now()), ('refund_cancellation_policy', 2, 'Refund v2', now());   -- scope + IP stay unpublished
insert into contracts (id, project_id) values ('32000000-0000-0000-0000-0000000000d1','32000000-0000-0000-0000-0000000000b1');
insert into contract_versions (id, contract_id, version_number, document_hash, state)
  values ('32000000-0000-0000-0000-000000000d11','32000000-0000-0000-0000-0000000000d1', 1, 'realhash', 'sent');

select throws_like($$ select fn_accept_contract_with_legal('32000000-0000-0000-0000-000000000d11','32000000-0000-0000-0000-000000000001',1,'stalehash') $$,
  '%stale contract view%', 'a stale contract view is still rejected through the wrapper');
select is((select count(*)::int from legal_acceptances where project_id is not null), 0, 'and a rejected acceptance leaves NO project legal record behind');

select is(fn_accept_contract_with_legal('32000000-0000-0000-0000-000000000d11','32000000-0000-0000-0000-000000000001',1,'realhash'), 2,
  'accepting the contract records the two PUBLISHED project documents (the unpublished ones are skipped)');
select is((select string_agg(document_key || ':' || document_version || ':' || event, ',' order by document_key) from legal_acceptances where project_id = '32000000-0000-0000-0000-0000000000b1'),
  'payment_terms:2:project_agreement,refund_cancellation_policy:2:project_agreement', 'each is tied to that project, its exact version and the event');
select is((select state from contract_versions where id = '32000000-0000-0000-0000-000000000d11'), 'accepted', 'and the contract itself is accepted');
select throws_like($$ select fn_accept_contract_with_legal('32000000-0000-0000-0000-000000000d11','32000000-0000-0000-0000-000000000001',1,'realhash') $$,
  '%already accepted%', 'a second acceptance is refused and writes no duplicate records');
select throws_ok($$ select fn_record_legal_acceptance('32000000-0000-0000-0000-000000000001','payment_terms',2,'project_agreement') $$, '23514', null,
  'a project_agreement record without a project is refused by the table constraint');

-- ================= the owner's content editor, through the real logged-in role =================
select set_config('app.current_user_id', '32000000-0000-0000-0000-000000000003', false);
set local role authenticated;
select lives_ok($$ insert into site_content (key, version, content, published_at, material_change) values ('terms_of_service', 7, 'Terms v7 by owner', now(), true) $$,
  'the owner can publish a new legal version, including the material_change flag, with their own session');
reset role;
select set_config('app.current_user_id', '32000000-0000-0000-0000-000000000002', false);
set local role authenticated;
select throws_ok($$ insert into site_content (key, version, content, published_at, material_change) values ('terms_of_service', 8, 'forged by a client', now(), false) $$, '42501', null,
  'an ordinary user cannot publish a legal version (RLS)');
reset role;
select is((select count(*)::int from site_content where key = 'terms_of_service' and version = 8), 0, 'and nothing was written');

-- ================= privileges / RLS =================
-- a user can read their OWN acceptance evidence, and nobody else's
select set_config('app.current_user_id', '32000000-0000-0000-0000-000000000002', false);
set local role authenticated;
select is((select count(*)::int from legal_acceptances), 0, 'RLS: Bob (no acceptances of his own) sees none of Alice''s records');
reset role;
select set_config('app.current_user_id', '32000000-0000-0000-0000-000000000001', false);
set local role authenticated;
select ok((select count(*) from legal_acceptances) >= 5, 'RLS: Alice sees her own records');
select throws_ok($$ select fn_record_legal_acceptance('32000000-0000-0000-0000-000000000001','terms_of_service',4,'signup') $$, '42501', null, 'a logged-in user cannot call the recording function directly');
select throws_ok($$ select * from fn_pending_legal_acceptances('32000000-0000-0000-0000-000000000001') $$, '42501', null, 'nor read anyone''s pending list through the function');
select throws_ok($$ insert into legal_acceptances (user_id, document_key, document_version, event) values ('32000000-0000-0000-0000-000000000002','terms_of_service',4,'signup') $$, '42501', null, 'nor insert a record by hand (forging an acceptance)');
reset role;

select * from finish();
rollback;
