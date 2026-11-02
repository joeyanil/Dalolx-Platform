-- pgTAP: portfolio media (Phase 13 / Phase 2, migration 0056).
begin;
select plan(36);

insert into auth.users (id, email) values
  ('40000000-0000-0000-0000-000000000001','founder@d'), ('40000000-0000-0000-0000-000000000002','eng@d'),
  ('40000000-0000-0000-0000-000000000003','client@a'),  ('40000000-0000-0000-0000-000000000004','admin@d');
insert into system_owners (user_id, bootstrap) values ('40000000-0000-0000-0000-000000000001', true);
insert into user_roles (user_id, role_id) select '40000000-0000-0000-0000-000000000002', id from roles where key = 'engineer';
insert into user_roles (user_id, role_id) select '40000000-0000-0000-0000-000000000004', id from roles where key = 'admin';

insert into portfolio_projects (id, title, slug, visibility) values
  ('40000000-0000-0000-0000-0000000000c1','Public study','public-study','public'),
  ('40000000-0000-0000-0000-0000000000c2','Private study','private-study','private');

-- files: 10 good images by the founder, one non-image category, one pending, one uploaded by a non-founder
insert into files (id, storage_key, category, lifecycle_state, uploaded_by, size_bytes, mime_type)
select ('40000000-0000-0000-0000-00000000f0' || lpad(g::text, 2, '0'))::uuid, 'portfolio_public/k' || g, 'portfolio_public', 'active',
       '40000000-0000-0000-0000-000000000001', 1000, 'image/png'
from generate_series(1, 10) g;
insert into files (id, storage_key, category, lifecycle_state, uploaded_by, size_bytes, mime_type) values
  ('40000000-0000-0000-0000-00000000f100','payment_evidence/k1','payment_evidence','active','40000000-0000-0000-0000-000000000001',1000,'image/png'),
  ('40000000-0000-0000-0000-00000000f101','portfolio_public/pending','portfolio_public','pending','40000000-0000-0000-0000-000000000001',1000,'image/png'),
  ('40000000-0000-0000-0000-00000000f102','portfolio_public/byeng','portfolio_public','active','40000000-0000-0000-0000-000000000002',1000,'image/png');

-- ---------- add ----------
select throws_ok($$ select fn_add_portfolio_media('40000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-0000000000c1','40000000-0000-0000-0000-00000000f001','A dashboard') $$, '42501', null, 'an engineer cannot add an image');
select throws_ok($$ select fn_add_portfolio_media('40000000-0000-0000-0000-000000000004','40000000-0000-0000-0000-0000000000c1','40000000-0000-0000-0000-00000000f001','A dashboard') $$, '42501', null, 'the admin role alone cannot add an image');
select throws_ok($$ select fn_add_portfolio_media('40000000-0000-0000-0000-000000000003','40000000-0000-0000-0000-0000000000c1','40000000-0000-0000-0000-00000000f001','A dashboard') $$, '42501', null, 'a client cannot add an image');
select throws_ok($$ select fn_add_portfolio_media('40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-0000000000c1','40000000-0000-0000-0000-00000000f001','') $$, '22023', null, 'empty alt text is refused');
select throws_ok($$ select fn_add_portfolio_media('40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-0000000000c1','40000000-0000-0000-0000-00000000f001','   ') $$, '22023', null, 'blank alt text is refused');
select throws_ok($$ select fn_add_portfolio_media('40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-0000000000c1','40000000-0000-0000-0000-00000000f001', repeat('a',161)) $$, '22023', null, 'alt text over 160 characters is refused');
select throws_ok($$ select fn_add_portfolio_media('40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-0000000000ff','40000000-0000-0000-0000-00000000f001','A dashboard') $$, 'P0002', null, 'an unknown case study is a not-found');
select throws_ok($$ select fn_add_portfolio_media('40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-0000000000c1','40000000-0000-0000-0000-0000000000ee','A dashboard') $$, 'P0002', null, 'an unknown file is a not-found');
select throws_ok($$ select fn_add_portfolio_media('40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-0000000000c1','40000000-0000-0000-0000-00000000f100','A dashboard') $$, '22023', null, 'a file of another category is refused');
select throws_ok($$ select fn_add_portfolio_media('40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-0000000000c1','40000000-0000-0000-0000-00000000f101','A dashboard') $$, '55000', null, 'a file whose upload is not finished is refused');
select throws_ok($$ select fn_add_portfolio_media('40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-0000000000c1','40000000-0000-0000-0000-00000000f102','A dashboard') $$, '42501', null, 'a file uploaded by a non-founder is refused');
select is((select count(*)::int from portfolio_media), 0, 'every refusal left no row behind');

select lives_ok($$ select fn_add_portfolio_media('40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-0000000000c1','40000000-0000-0000-0000-00000000f001','  Cover shot  ') $$, 'the founder adds the first image');
select is((select alt_text || '/' || sort_order from portfolio_media), 'Cover shot/0', 'alt text is trimmed and the first image is the cover (order 0)');
select throws_ok($$ select fn_add_portfolio_media('40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-0000000000c2','40000000-0000-0000-0000-00000000f001','Again') $$, '23505', null, 'one file cannot back two images');
select lives_ok($$ select fn_add_portfolio_media('40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-0000000000c1',('40000000-0000-0000-0000-00000000f00' || g)::uuid, 'Image ' || g) from generate_series(2,8) g $$, 'images 2 to 8 are accepted');
select is((select count(*)::int from portfolio_media where portfolio_project_id='40000000-0000-0000-0000-0000000000c1'), 8, 'eight images stored');
select throws_ok($$ select fn_add_portfolio_media('40000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-0000000000c1','40000000-0000-0000-0000-00000000f009','Ninth') $$, '54000', null, 'a ninth image is refused');
select is((select array_agg(sort_order order by sort_order) from portfolio_media where portfolio_project_id='40000000-0000-0000-0000-0000000000c1'), array[0,1,2,3,4,5,6,7], 'order is contiguous 0..7');

-- ---------- move ----------
select throws_ok($$ select fn_move_portfolio_media('40000000-0000-0000-0000-000000000002',(select id from portfolio_media where alt_text='Image 2'),'up') $$, '42501', null, 'a non-founder cannot reorder');
select throws_ok($$ select fn_move_portfolio_media('40000000-0000-0000-0000-000000000001',(select id from portfolio_media where alt_text='Image 2'),'sideways') $$, '22023', null, 'direction must be up or down');
select is((select fn_move_portfolio_media('40000000-0000-0000-0000-000000000001',(select id from portfolio_media where alt_text='Image 2'),'up')), true, 'moving image 2 up succeeds');
select is((select alt_text from portfolio_media where portfolio_project_id='40000000-0000-0000-0000-0000000000c1' and sort_order = 0), 'Image 2', 'image 2 is now the cover');
select is((select alt_text from portfolio_media where portfolio_project_id='40000000-0000-0000-0000-0000000000c1' and sort_order = 1), 'Cover shot', 'the old cover moved to second place');
select is((select fn_move_portfolio_media('40000000-0000-0000-0000-000000000001',(select id from portfolio_media where alt_text='Image 2'),'up')), false, 'moving the cover up again is a no-op');
select is((select fn_move_portfolio_media('40000000-0000-0000-0000-000000000001',(select id from portfolio_media where alt_text='Image 8'),'down')), false, 'moving the last image down is a no-op');

-- ---------- alt text ----------
select throws_ok($$ select fn_set_portfolio_media_alt('40000000-0000-0000-0000-000000000001',(select id from portfolio_media where alt_text='Image 3'),'') $$, '22023', null, 'alt text cannot be cleared');
select lives_ok($$ select fn_set_portfolio_media_alt('40000000-0000-0000-0000-000000000001',(select id from portfolio_media where alt_text='Image 3'),'Team at work') $$, 'alt text can be changed');
select throws_ok($$ select fn_set_portfolio_media_alt('40000000-0000-0000-0000-000000000002',(select id from portfolio_media where alt_text='Team at work'),'x') $$, '42501', null, 'a non-founder cannot change alt text');

-- ---------- remove ----------
select throws_ok($$ select fn_remove_portfolio_media('40000000-0000-0000-0000-000000000002',(select id from portfolio_media where alt_text='Image 8')) $$, '42501', null, 'a non-founder cannot remove an image');
select lives_ok($$ select fn_remove_portfolio_media('40000000-0000-0000-0000-000000000001',(select id from portfolio_media where alt_text='Image 2')) $$, 'the founder removes the cover');
select is((select lifecycle_state::text from files where id='40000000-0000-0000-0000-00000000f002'), 'scheduled_for_deletion', 'its file is scheduled for deletion in the same transaction');
select is((select array_agg(sort_order order by sort_order) from portfolio_media where portfolio_project_id='40000000-0000-0000-0000-0000000000c1'), array[0,1,2,3,4,5,6], 'order is renumbered contiguously after a removal');

-- ---------- privileges and RLS ----------
select is_empty($$ select p.proname from pg_proc p where p.pronamespace='public'::regnamespace
  and p.proname in ('fn_add_portfolio_media','fn_move_portfolio_media','fn_set_portfolio_media_alt','fn_remove_portfolio_media')
  and (not p.prosecdef or has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE')
       or not has_function_privilege('service_role',p.oid,'EXECUTE')) $$, 'the four functions are definer, closed to anon/authenticated, open to service_role');
select is((select count(*)::int from information_schema.role_table_grants where table_name='portfolio_media' and grantee in ('authenticated','anon') and privilege_type in ('INSERT','UPDATE','DELETE')), 0, 'authenticated/anon hold no write privilege on portfolio_media');

insert into portfolio_media (portfolio_project_id, file_id, sort_order, alt_text)
  values ('40000000-0000-0000-0000-0000000000c2','40000000-0000-0000-0000-00000000f009',0,'Private image');

set local role anon;
select is((select count(*)::int from portfolio_media), 7, 'anonymous visitors see only the media of the public case study');
reset role;

select * from finish();
rollback;
