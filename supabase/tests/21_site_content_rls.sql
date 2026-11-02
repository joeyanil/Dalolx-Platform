-- pgTAP test: site_content RLS, exercised as the REAL `authenticated` role.
-- POST /api/site-content (Phase 8 Content management page) deliberately does
-- no authorization of its own beyond "has a session" — site_content_write
-- (0013, fn_is_founder_or_owner()) is the actual boundary, so it needs its
-- own regression test rather than being assumed from the policy text.
begin;
select plan(7);

insert into auth.users (id, email) values
  ('91000000-0000-0000-0000-000000000001', 'owner@test'),
  ('91000000-0000-0000-0000-000000000002', 'engineer@test'),
  ('91000000-0000-0000-0000-000000000003', 'client@test');

select fn_grant_owner('91000000-0000-0000-0000-000000000001', null);
insert into user_roles (user_id, role_id)
  select '91000000-0000-0000-0000-000000000002', id from roles where key = 'engineer';
insert into user_roles (user_id, role_id)
  select '91000000-0000-0000-0000-000000000003', id from roles where key = 'client';

-- Seed one published and one draft entry as the superuser.
insert into site_content (key, version, content, published_at) values
  ('t_published', 1, 'live copy', now()),
  ('t_draft', 1, 'unreleased copy', null);

-- T1: a client cannot insert a new content version (the Edit action).
set role authenticated;
set local app.current_user_id = '91000000-0000-0000-0000-000000000003';
select throws_ok(
  $$insert into site_content (key, version, content) values ('t_published', 2, 'defaced')$$,
  '42501', null,
  'a client cannot write site_content'
);
reset role;

-- T2: a non-founder team member (engineer) cannot either.
set role authenticated;
set local app.current_user_id = '91000000-0000-0000-0000-000000000002';
select throws_ok(
  $$insert into site_content (key, version, content) values ('t_published', 2, 'defaced')$$,
  '42501', null,
  'an engineer (not founder/owner) cannot write site_content'
);
reset role;

-- T3: the owner can add a new version.
set role authenticated;
set local app.current_user_id = '91000000-0000-0000-0000-000000000001';
select lives_ok(
  $$insert into site_content (key, version, content, published_at) values ('t_published', 2, 'v2 copy', now())$$,
  'the owner can insert a new site_content version'
);
reset role;

-- T4: (key, version) uniqueness still guards concurrent double-edits — two
-- editors racing to the same next version can't both win.
set role authenticated;
set local app.current_user_id = '91000000-0000-0000-0000-000000000001';
select throws_ok(
  $$insert into site_content (key, version, content) values ('t_published', 2, 'racing edit')$$,
  '23505', null,
  'a duplicate (key, version) is rejected'
);
reset role;

-- T5: a client sees published entries but not drafts (draft leak check).
set role authenticated;
set local app.current_user_id = '91000000-0000-0000-0000-000000000003';
select is(
  (select count(*)::int from site_content where key = 't_draft'),
  0,
  'a client cannot read an unpublished draft'
);
select ok(
  (select count(*) from site_content where key = 't_published' and published_at is not null) >= 1,
  'a client can read published content'
);
reset role;

-- T6: the owner sees drafts (needed for the Content management page).
set role authenticated;
set local app.current_user_id = '91000000-0000-0000-0000-000000000001';
select is(
  (select count(*)::int from site_content where key = 't_draft'),
  1,
  'the owner can read unpublished drafts'
);
reset role;

select * from finish();
rollback;
