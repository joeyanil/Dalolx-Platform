-- pgTAP: a client org_admin can edit their own company profile and nobody else's (Phase 12, migration 0051).
begin;
select plan(15);

insert into auth.users (id, email) values
  ('35000000-0000-0000-0000-000000000001','admin@c1'), ('35000000-0000-0000-0000-000000000002','contact@c1'),
  ('35000000-0000-0000-0000-000000000003','admin@c2'), ('35000000-0000-0000-0000-000000000004','team@dalolx');
insert into organizations (id, name, kind, country) values
  ('35000000-0000-0000-0000-0000000000a1','Acme','client','FR'), ('35000000-0000-0000-0000-0000000000a2','Other','client',null),
  ('35000000-0000-0000-0000-0000000000a3','Dalolx','dalolx',null);
insert into organization_members (organization_id, user_id, org_role) values
  ('35000000-0000-0000-0000-0000000000a1','35000000-0000-0000-0000-000000000001','org_admin'),
  ('35000000-0000-0000-0000-0000000000a1','35000000-0000-0000-0000-000000000002','project_contact'),
  ('35000000-0000-0000-0000-0000000000a2','35000000-0000-0000-0000-000000000003','org_admin');
insert into user_roles (user_id, role_id) select '35000000-0000-0000-0000-000000000004', id from roles where key = 'engineer';

select lives_ok($$ select fn_update_organization_profile('35000000-0000-0000-0000-000000000001','35000000-0000-0000-0000-0000000000a1','Acme Ltd','Egypt','USD','en') $$, 'the org_admin can edit their own company');
select is((select name || '|' || country || '|' || preferred_currency || '|' || preferred_language from organizations where id = '35000000-0000-0000-0000-0000000000a1'), 'Acme Ltd|Egypt|USD|en', 'all four fields saved');

select fn_update_organization_profile('35000000-0000-0000-0000-000000000001','35000000-0000-0000-0000-0000000000a1',null,null,'EUR',null);
select is((select name || '|' || country || '|' || preferred_currency from organizations where id = '35000000-0000-0000-0000-0000000000a1'), 'Acme Ltd|Egypt|EUR', 'NULL parameters leave a field unchanged');
select fn_update_organization_profile('35000000-0000-0000-0000-000000000001','35000000-0000-0000-0000-0000000000a1',null,'',null,null);
select is((select country from organizations where id = '35000000-0000-0000-0000-0000000000a1'), null, 'an empty string clears the field');

select lives_ok($$ select fn_update_organization_profile('35000000-0000-0000-0000-000000000004','35000000-0000-0000-0000-0000000000a1',null,'Germany',null,null) $$, 'a team member can edit a client company (support use)');
select throws_ok($$ select fn_update_organization_profile('35000000-0000-0000-0000-000000000002','35000000-0000-0000-0000-0000000000a1','Hijack',null,null,null) $$, '42501', null, 'a non-admin member of the org cannot edit it');
select throws_ok($$ select fn_update_organization_profile('35000000-0000-0000-0000-000000000003','35000000-0000-0000-0000-0000000000a1','Hijack',null,null,null) $$, '42501', null, 'an org_admin of ANOTHER organization cannot edit it');
select is((select name from organizations where id = '35000000-0000-0000-0000-0000000000a1'), 'Acme Ltd', 'and nothing changed');
select throws_ok($$ select fn_update_organization_profile('35000000-0000-0000-0000-000000000003','35000000-0000-0000-0000-0000000000a3','Mine',null,null,null) $$, '42501', null, 'nobody outside the team can edit the Dalolx organization');

select throws_ok($$ select fn_update_organization_profile('35000000-0000-0000-0000-000000000001','35000000-0000-0000-0000-0000000000a1','',null,null,null) $$, '22023', null, 'a blank company name is refused');
select throws_ok($$ select fn_update_organization_profile('35000000-0000-0000-0000-000000000001','35000000-0000-0000-0000-0000000000a1',null,null,'dollars',null) $$, '22023', null, 'a malformed currency is refused');
select throws_ok($$ select fn_update_organization_profile('35000000-0000-0000-0000-000000000001','35000000-0000-0000-0000-0000000000a1',null,null,null,'English') $$, '22023', null, 'a malformed language is refused');
select throws_ok($$ select fn_update_organization_profile('35000000-0000-0000-0000-000000000001','35000000-0000-0000-0000-0000000000f1','x',null,null,null) $$, 'P0002', null, 'an unknown organization is reported');

set local role authenticated;
select throws_ok($$ select fn_update_organization_profile('35000000-0000-0000-0000-000000000001','35000000-0000-0000-0000-0000000000a1','Direct',null,null,null) $$, '42501', null, 'a logged-in user cannot call the function directly (the server decides who the actor is)');
select set_config('app.current_user_id', '35000000-0000-0000-0000-000000000001', false);
update organizations set name = 'Direct' where id = '35000000-0000-0000-0000-0000000000a1';
reset role;
select is((select name from organizations where id = '35000000-0000-0000-0000-0000000000a1'), 'Acme Ltd', 'nor edit the table directly: even their own org_admin''s direct UPDATE changes nothing (RLS)');

select * from finish();
rollback;
