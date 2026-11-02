-- pgTAP: testimonials lifecycle (Phase 13 / Phase 1, migration 0055).
begin;
select plan(42);

insert into auth.users (id, email) values
  ('39000000-0000-0000-0000-000000000001','client@a'), ('39000000-0000-0000-0000-000000000002','founder@d'),
  ('39000000-0000-0000-0000-000000000003','eng@d'),    ('39000000-0000-0000-0000-000000000004','stranger@x'),
  ('39000000-0000-0000-0000-000000000005','client@b');
insert into system_owners (user_id, bootstrap) values ('39000000-0000-0000-0000-000000000002', true);
insert into user_roles (user_id, role_id) select '39000000-0000-0000-0000-000000000003', id from roles where key = 'engineer';
insert into organizations (id, name, kind) values ('39000000-0000-0000-0000-0000000000a1','Acme','client'), ('39000000-0000-0000-0000-0000000000a2','Bolt','client');
insert into organization_members (organization_id, user_id, org_role) values
  ('39000000-0000-0000-0000-0000000000a1','39000000-0000-0000-0000-000000000001','org_admin'),
  ('39000000-0000-0000-0000-0000000000a2','39000000-0000-0000-0000-000000000005','org_admin');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('39000000-0000-0000-0000-0000000000b1','39000000-0000-0000-0000-0000000000a1','Done','completed','fixed_project','build_and_handoff'),
  ('39000000-0000-0000-0000-0000000000b2','39000000-0000-0000-0000-0000000000a1','Live','in_progress','fixed_project','build_and_handoff'),
  ('39000000-0000-0000-0000-0000000000b3','39000000-0000-0000-0000-0000000000a1','Closed','closed','fixed_project','build_and_handoff');

-- ---------- submit ----------
select throws_ok($$ select fn_submit_testimonial('39000000-0000-0000-0000-000000000004','39000000-0000-0000-0000-0000000000b1','A great team to work with','Sam',null,true) $$, '42501', null, 'a stranger cannot submit feedback');
select throws_ok($$ select fn_submit_testimonial('39000000-0000-0000-0000-000000000005','39000000-0000-0000-0000-0000000000b1','A great team to work with','Sam',null,true) $$, '42501', null, 'a member of ANOTHER organization cannot submit on this project');
select throws_ok($$ select fn_submit_testimonial('39000000-0000-0000-0000-000000000003','39000000-0000-0000-0000-0000000000b1','A great team to work with','Sam',null,true) $$, '42501', null, 'a team member cannot submit a client testimonial');
select throws_ok($$ select fn_submit_testimonial('39000000-0000-0000-0000-000000000001','39000000-0000-0000-0000-0000000000b2','A great team to work with','Sam',null,true) $$, '55000', null, 'feedback on a project that is still in progress is refused');
select throws_ok($$ select fn_submit_testimonial('39000000-0000-0000-0000-000000000001','39000000-0000-0000-0000-0000000000b1','too short','Sam',null,true) $$, '22023', null, 'a quote under 10 characters is refused');
select throws_ok($$ select fn_submit_testimonial('39000000-0000-0000-0000-000000000001','39000000-0000-0000-0000-0000000000b1', repeat('x',601),'Sam',null,true) $$, '22023', null, 'a quote over 600 characters is refused');
select throws_ok($$ select fn_submit_testimonial('39000000-0000-0000-0000-000000000001','39000000-0000-0000-0000-0000000000b1','A great team to work with','S',null,true) $$, '22023', null, 'an author name under 2 characters is refused');
select throws_ok($$ select fn_submit_testimonial('39000000-0000-0000-0000-000000000001','39000000-0000-0000-0000-0000000000ff','A great team to work with','Sam',null,true) $$, 'P0002', null, 'an unknown project is a not-found');
select is((select count(*)::int from testimonials), 0, 'every refusal left no row behind');

select lives_ok($$ select fn_submit_testimonial('39000000-0000-0000-0000-000000000001','39000000-0000-0000-0000-0000000000b1','  A great team to work with  ','Sam Client','CTO',true) $$, 'a client member submits on a completed project');
select is((select organization_id::text from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'), '39000000-0000-0000-0000-0000000000a1', 'organization comes from the project');
select is((select visibility from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'), 'private', 'a new testimonial is private');
select is((select original_quote = quote and quote = 'A great team to work with' from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'), true, 'quote is trimmed and original_quote keeps the client text');
select throws_ok($$ select fn_submit_testimonial('39000000-0000-0000-0000-000000000001','39000000-0000-0000-0000-0000000000b1','Another try at it','Sam',null,true) $$, '23505', null, 'a second testimonial for the same project is refused');
select lives_ok($$ select fn_submit_testimonial('39000000-0000-0000-0000-000000000001','39000000-0000-0000-0000-0000000000b3','Private feedback only','Sam',null,false) $$, 'a closed project accepts feedback, with consent unticked');
select is((select client_consent_given from testimonials where project_id='39000000-0000-0000-0000-0000000000b3'), false, 'consent unticked is stored as false (private feedback)');

-- ---------- publish / unpublish ----------
select throws_ok($$ select fn_set_testimonial_visibility('39000000-0000-0000-0000-000000000003',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'),'public') $$, '42501', null, 'a non-founder team member cannot publish');
select throws_ok($$ select fn_set_testimonial_visibility('39000000-0000-0000-0000-000000000001',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'),'public') $$, '42501', null, 'the client cannot publish their own testimonial');
select throws_ok($$ select fn_set_testimonial_visibility('39000000-0000-0000-0000-000000000002',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b3'),'public') $$, '23514', null, 'publishing without consent is refused');
select throws_ok($$ select fn_set_testimonial_visibility('39000000-0000-0000-0000-000000000002',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'),'everyone') $$, '22023', null, 'visibility must be public or private');
select throws_ok($$ update testimonials set visibility = 'public' where project_id='39000000-0000-0000-0000-0000000000b3' $$, '23514', null, 'the CHECK refuses a public testimonial without consent even for a direct write');
select lives_ok($$ select fn_set_testimonial_visibility('39000000-0000-0000-0000-000000000002',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'),'public') $$, 'the founder/owner publishes a consented testimonial');
select is((select visibility from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'), 'public', 'it is public now');

-- ---------- edit the wording ----------
select throws_ok($$ select fn_edit_testimonial('39000000-0000-0000-0000-000000000003',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'),'Edited by an engineer') $$, '42501', null, 'a non-founder cannot edit the wording');
select throws_ok($$ select fn_edit_testimonial('39000000-0000-0000-0000-000000000002',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'),'short') $$, '22023', null, 'an edited quote must still be 10-600 characters');
select is((select fn_edit_testimonial('39000000-0000-0000-0000-000000000002',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'),'A great team.')), 'A great team to work with', 'the founder edits the wording and gets the previous wording back for the audit trail');
select is((select quote from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'), 'A great team.', 'the published wording changed');
select is((select original_quote from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'), 'A great team to work with', 'original_quote is unchanged by the edit');
select is((select fn_edit_testimonial('39000000-0000-0000-0000-000000000002',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'),'A great team.')), null, 'saving identical text reports no change (null)');
select throws_ok($$ update testimonials set original_quote = 'rewritten' where project_id='39000000-0000-0000-0000-0000000000b1' $$, '55000', null, 'a trigger forbids changing original_quote, whoever writes');

-- ---------- withdraw ----------
select throws_ok($$ select fn_withdraw_testimonial('39000000-0000-0000-0000-000000000005',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b1')) $$, '42501', null, 'another organization cannot withdraw it');
select throws_ok($$ select fn_withdraw_testimonial('39000000-0000-0000-0000-000000000002',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b1')) $$, '42501', null, 'the team cannot withdraw on the client''s behalf');
select is((select fn_withdraw_testimonial('39000000-0000-0000-0000-000000000001',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'))), true, 'the client withdraws consent');
select is((select client_consent_given::text || '/' || visibility from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'), 'false/private', 'withdrawing clears consent AND unpublishes in one step');
select is((select fn_withdraw_testimonial('39000000-0000-0000-0000-000000000001',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'))), false, 'withdrawing twice is a harmless no-op');
select throws_ok($$ select fn_set_testimonial_visibility('39000000-0000-0000-0000-000000000002',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b1'),'public') $$, '23514', null, 'a withdrawn testimonial cannot be re-published');

-- ---------- privileges and RLS ----------
select is_empty($$ select p.proname from pg_proc p where p.pronamespace='public'::regnamespace
  and p.proname in ('fn_submit_testimonial','fn_set_testimonial_visibility','fn_edit_testimonial','fn_withdraw_testimonial')
  and (not p.prosecdef or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE')
       or not has_function_privilege('service_role',p.oid,'EXECUTE')) $$, 'the four functions are definer, closed to anon/authenticated, open to service_role');

select fn_set_testimonial_visibility('39000000-0000-0000-0000-000000000002',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b3'),'private');
update testimonials set client_consent_given = true where project_id='39000000-0000-0000-0000-0000000000b3';
select fn_set_testimonial_visibility('39000000-0000-0000-0000-000000000002',(select id from testimonials where project_id='39000000-0000-0000-0000-0000000000b3'),'public');

set local role anon;
select is((select count(*)::int from testimonials), 1, 'anonymous visitors see only the public, consented testimonial');
reset role;

select set_config('app.current_user_id', '39000000-0000-0000-0000-000000000001', false);
set local role authenticated;
select throws_ok($$ insert into testimonials (organization_id, project_id, quote, original_quote, author_name) values ('39000000-0000-0000-0000-0000000000a1','39000000-0000-0000-0000-0000000000b2','Direct insert attempt','Direct insert attempt','Sam') $$, '42501', null, 'a client cannot insert directly');
select throws_ok($$ update testimonials set visibility = 'public' $$, '42501', null, 'a client cannot update directly');
select is((select count(*)::int from testimonials), 2, 'the client reads their own organization''s testimonials');
reset role;

select set_config('app.current_user_id', '39000000-0000-0000-0000-000000000005', false);
set local role authenticated;
select is((select count(*)::int from testimonials where organization_id = '39000000-0000-0000-0000-0000000000a1' and visibility = 'private'), 0, 'another organization sees none of the private ones');
reset role;

select * from finish();
rollback;
