-- pgTAP: client closes a support request; client re-grants testimonial consent (migration 0062).
begin;
select plan(22);

insert into auth.users (id, email) values ('46000000-0000-0000-0000-000000000001','c1@a'), ('46000000-0000-0000-0000-000000000002','c2@b'), ('46000000-0000-0000-0000-000000000003','e@d'), ('46000000-0000-0000-0000-000000000004','f@d'), ('46000000-0000-0000-0000-000000000005','o@d'), ('46000000-0000-0000-0000-000000000006','s@x') on conflict do nothing;
insert into profiles (id, full_name) values ('46000000-0000-0000-0000-000000000001','C One'), ('46000000-0000-0000-0000-000000000002','C Two'), ('46000000-0000-0000-0000-000000000003','Eng'), ('46000000-0000-0000-0000-000000000004','Founder'), ('46000000-0000-0000-0000-000000000005','Owner'), ('46000000-0000-0000-0000-000000000006','Stranger') on conflict (id) do update set full_name = excluded.full_name;
insert into system_owners (user_id, bootstrap) values ('46000000-0000-0000-0000-000000000005', true);
insert into user_roles (user_id, role_id, approved_by) select '46000000-0000-0000-0000-000000000004'::uuid, r.id, '46000000-0000-0000-0000-000000000005'::uuid from roles r where r.key = 'founder';
insert into user_roles (user_id, role_id) select u.id::uuid, r.id from (values ('46000000-0000-0000-0000-000000000003','engineer'), ('46000000-0000-0000-0000-000000000001','client'), ('46000000-0000-0000-0000-000000000002','client')) as u(id, k) join roles r on r.key = u.k::text;
insert into organizations (id, name, kind) values ('46000000-0000-0000-0000-0000000000a1','Acme','client'), ('46000000-0000-0000-0000-0000000000a2','Bolt','client');
insert into organization_members (organization_id, user_id, org_role) values ('46000000-0000-0000-0000-0000000000a1','46000000-0000-0000-0000-000000000001','org_admin'), ('46000000-0000-0000-0000-0000000000a2','46000000-0000-0000-0000-000000000002','org_admin');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values ('46000000-0000-0000-0000-0000000000b1','46000000-0000-0000-0000-0000000000a1','Site','completed','fixed_project','build_and_handoff');
insert into support_requests (id, organization_id, created_by, category, subject, body, status, resolved_at) values
  ('46000000-0000-0000-0000-0000000000c1','46000000-0000-0000-0000-0000000000a1','46000000-0000-0000-0000-000000000001','project','First question','A long enough message body.','open', null),
  ('46000000-0000-0000-0000-0000000000c2','46000000-0000-0000-0000-0000000000a1','46000000-0000-0000-0000-000000000001','project','Second question','Another long enough body.','resolved', timestamptz '2026-01-01 00:00:00+00');
insert into testimonials (id, organization_id, project_id, quote, original_quote, author_name, client_consent_given, visibility) values
  ('46000000-0000-0000-0000-0000000000d1','46000000-0000-0000-0000-0000000000a1','46000000-0000-0000-0000-0000000000b1','A great team to work with','A great team to work with','Ann Client', false, 'private');
insert into testimonials (id, organization_id, quote, original_quote, author_name, client_consent_given, visibility) values
  ('46000000-0000-0000-0000-0000000000d2','46000000-0000-0000-0000-0000000000a1','Another good quote here','Another good quote here','Ann Client', true, 'public');

select throws_ok($$select fn_close_support_request('46000000-0000-0000-0000-000000000002','46000000-0000-0000-0000-0000000000c1')$$, '42501', null, 'a member of ANOTHER organization cannot close the request');
select throws_ok($$select fn_close_support_request('46000000-0000-0000-0000-000000000006','46000000-0000-0000-0000-0000000000c1')$$, '42501', null, 'a stranger cannot close it');
select throws_ok($$select fn_close_support_request('46000000-0000-0000-0000-000000000003','46000000-0000-0000-0000-0000000000c1')$$, '42501', null, 'a team member cannot close it on behalf of the client (the team uses its own controls)');
select throws_ok($$select fn_close_support_request('46000000-0000-0000-0000-000000000001','46000000-0000-0000-0000-0000000000ff')$$, 'P0002', null, 'an unknown request is a not-found');
select is((select count(*)::int from support_requests where status = 'closed'), 0, 'every refusal left the requests untouched');
select lives_ok($$select fn_close_support_request('46000000-0000-0000-0000-000000000001','46000000-0000-0000-0000-0000000000c1')$$, 'a member of the organization closes an open request');
select is((select status || '/' || (resolved_at is not null) from support_requests where id = '46000000-0000-0000-0000-0000000000c1'), 'closed/true', 'it is closed and resolved_at is stamped');
select throws_ok($$select fn_close_support_request('46000000-0000-0000-0000-000000000001','46000000-0000-0000-0000-0000000000c1')$$, '55000', null, 'closing twice is a state conflict');
select lives_ok($$select fn_close_support_request('46000000-0000-0000-0000-000000000001','46000000-0000-0000-0000-0000000000c2')$$, 'a resolved request can be closed too');
select is((select resolved_at = timestamptz '2026-01-01 00:00:00+00' from support_requests where id = '46000000-0000-0000-0000-0000000000c2'), true, 'an existing resolved_at is kept, not overwritten');
select throws_ok($$select fn_update_support_request('46000000-0000-0000-0000-000000000004','46000000-0000-0000-0000-0000000000c1','open',null,null,false)$$, '55000', null, 'a closed request cannot be reopened by the team either');
select throws_ok($$select fn_regrant_testimonial_consent('46000000-0000-0000-0000-000000000002','46000000-0000-0000-0000-0000000000d1')$$, '42501', null, 'another organization cannot give consent for this testimonial');
select throws_ok($$select fn_regrant_testimonial_consent('46000000-0000-0000-0000-000000000004','46000000-0000-0000-0000-0000000000d1')$$, '42501', null, 'the team cannot give consent on the client behalf');
select throws_ok($$select fn_regrant_testimonial_consent('46000000-0000-0000-0000-000000000001','46000000-0000-0000-0000-0000000000fe')$$, 'P0002', null, 'an unknown testimonial is a not-found');
select is((select client_consent_given::text || '/' || visibility from testimonials where id = '46000000-0000-0000-0000-0000000000d1'), 'false/private', 'before: no consent, private');
select is((select fn_regrant_testimonial_consent('46000000-0000-0000-0000-000000000001','46000000-0000-0000-0000-0000000000d1')), true, 'the client gives consent again');
select is((select client_consent_given::text || '/' || visibility from testimonials where id = '46000000-0000-0000-0000-0000000000d1'), 'true/private', 'consent is back and it is STILL private: only a founder can publish it');
select is((select fn_regrant_testimonial_consent('46000000-0000-0000-0000-000000000001','46000000-0000-0000-0000-0000000000d1')), false, 'giving consent twice is a harmless no-op');
select is((select client_consent_given::text || '/' || visibility from testimonials where id = '46000000-0000-0000-0000-0000000000d2'), 'true/public', 'a testimonial that was never withdrawn is not touched by anyone');
select lives_ok($$select fn_set_testimonial_visibility('46000000-0000-0000-0000-000000000004','46000000-0000-0000-0000-0000000000d1','public')$$, 'a founder can now publish it again');
select is((select visibility from testimonials where id = '46000000-0000-0000-0000-0000000000d1'), 'public', 'published after the founder acted');
select is((select count(*)::int from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('fn_close_support_request','fn_regrant_testimonial_consent') and p.prosecdef and not has_function_privilege('anon',p.oid,'EXECUTE') and not has_function_privilege('authenticated',p.oid,'EXECUTE') and has_function_privilege('service_role',p.oid,'EXECUTE')), 2, 'both functions are definer, closed to anon/authenticated, open to service_role');

select * from finish();
rollback;
