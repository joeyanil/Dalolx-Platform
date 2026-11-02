-- pgTAP: milestone review deadline comes from system_settings (Phase 11, migration 0045; Master Spec §5.4).
begin;
select plan(8);

insert into auth.users (id, email) values ('30000000-0000-0000-0000-000000000001','pm@test');
insert into organizations (id, name, kind) values ('30000000-0000-0000-0000-0000000000a1','O','client');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model)
  values ('30000000-0000-0000-0000-0000000000b1','30000000-0000-0000-0000-0000000000a1','P','in_progress','fixed_project','build_and_handoff');
insert into milestones (id, project_id, title, amount, sequence, status) values
  ('30000000-0000-0000-0000-0000000000c1','30000000-0000-0000-0000-0000000000b1','M1',100,1,'pending'),
  ('30000000-0000-0000-0000-0000000000c2','30000000-0000-0000-0000-0000000000b1','M2',100,2,'pending'),
  ('30000000-0000-0000-0000-0000000000c3','30000000-0000-0000-0000-0000000000b1','M3',100,3,'pending'),
  ('30000000-0000-0000-0000-0000000000c4','30000000-0000-0000-0000-0000000000b1','M4',100,4,'pending');

select is((select value from system_settings where key = 'milestone_review_deadline_days'), '7'::jsonb,
  'founders'' chosen review period (7 days) is the seeded value after migrations');
select is((select value from system_settings where key = 'on_hold_reminder_days'), '[2, 5, 10]'::jsonb,
  'founders'' chosen on-hold reminder ladder (day 2, 5, 10) is the seeded value');

-- delivery uses the setting
select fn_deliver_milestone('30000000-0000-0000-0000-0000000000c1','30000000-0000-0000-0000-000000000001');
select is((select (first_review_deadline::date - delivered_at::date) from milestones where id = '30000000-0000-0000-0000-0000000000c1'), 7,
  'delivering with the default setting gives a 7-day review window');

-- editing the setting changes the NEXT delivery (it is real, not decorative)
update system_settings set value = '3'::jsonb where key = 'milestone_review_deadline_days';
update projects set status = 'in_progress' where id = '30000000-0000-0000-0000-0000000000b1';
update milestones set status = 'pending' where id = '30000000-0000-0000-0000-0000000000c2';
select fn_deliver_milestone('30000000-0000-0000-0000-0000000000c2','30000000-0000-0000-0000-000000000001');
select is((select (first_review_deadline::date - delivered_at::date) from milestones where id = '30000000-0000-0000-0000-0000000000c2'), 3,
  'changing the setting to 3 changes the next delivery to a 3-day window');

-- a broken setting never blocks a delivery: it falls back to 7
update system_settings set value = '"soon"'::jsonb where key = 'milestone_review_deadline_days';
update projects set status = 'in_progress' where id = '30000000-0000-0000-0000-0000000000b1';
update milestones set status = 'pending' where id = '30000000-0000-0000-0000-0000000000c3';
select fn_deliver_milestone('30000000-0000-0000-0000-0000000000c3','30000000-0000-0000-0000-000000000001');
select is((select (first_review_deadline::date - delivered_at::date) from milestones where id = '30000000-0000-0000-0000-0000000000c3'), 7,
  'a non-numeric setting falls back to 7 days instead of failing the delivery');

update system_settings set value = '-2'::jsonb where key = 'milestone_review_deadline_days';
update projects set status = 'in_progress' where id = '30000000-0000-0000-0000-0000000000b1';
update milestones set status = 'pending' where id = '30000000-0000-0000-0000-0000000000c4';
select fn_deliver_milestone('30000000-0000-0000-0000-0000000000c4','30000000-0000-0000-0000-000000000001');
select is((select (first_review_deadline::date - delivered_at::date) from milestones where id = '30000000-0000-0000-0000-0000000000c4'), 7,
  'a zero/negative setting falls back to 7 days');

delete from system_settings where key = 'milestone_review_deadline_days';
update projects set status = 'in_progress' where id = '30000000-0000-0000-0000-0000000000b1';
update milestones set status = 'pending' where id = '30000000-0000-0000-0000-0000000000c1';
select lives_ok($$ select fn_deliver_milestone('30000000-0000-0000-0000-0000000000c1','30000000-0000-0000-0000-000000000001') $$,
  'a missing setting row does not block delivery');

set local role authenticated;
select throws_ok($$ select fn_deliver_milestone('30000000-0000-0000-0000-0000000000c2','30000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'the function is still server-only (0038 grants survive the redefinition)');
reset role;

select * from finish();
rollback;
