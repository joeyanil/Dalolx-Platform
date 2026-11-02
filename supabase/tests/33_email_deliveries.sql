-- pgTAP: email delivery queue (Phase 12, migration 0049).
begin;
select plan(14);

insert into auth.users (id, email) values ('33000000-0000-0000-0000-000000000001','a@test'), ('33000000-0000-0000-0000-000000000002','b@test');
insert into email_deliveries (id, user_id, event_type, subject, body, next_attempt_at, status) values
  ('33000000-0000-0000-0000-0000000000a1','33000000-0000-0000-0000-000000000001','t','due','b', now() - interval '1 minute','pending'),
  ('33000000-0000-0000-0000-0000000000a2','33000000-0000-0000-0000-000000000001','t','later','b', now() + interval '1 hour','pending'),
  ('33000000-0000-0000-0000-0000000000a3','33000000-0000-0000-0000-000000000002','t','done','b', now() - interval '1 hour','pending'),
  ('33000000-0000-0000-0000-0000000000a4','33000000-0000-0000-0000-000000000002','t','dead','b', now() - interval '1 hour','pending');
update email_deliveries set status='sent', sent_at=now() where id = '33000000-0000-0000-0000-0000000000a3';
update email_deliveries set status='failed' where id = '33000000-0000-0000-0000-0000000000a4';

select is((select count(*)::int from fn_claim_email_deliveries(50)), 1, 'only the due, still-pending row is claimed');
select is((select count(*)::int from fn_claim_email_deliveries(50)), 0, 'claiming again returns nothing: the claim leased the row (no double-send)');
select ok((select next_attempt_at > now() + interval '5 minutes' from email_deliveries where id = '33000000-0000-0000-0000-0000000000a1'), 'the lease pushes next_attempt_at into the future');
select is((select status from email_deliveries where id = '33000000-0000-0000-0000-0000000000a2'), 'pending', 'a not-yet-due row is untouched');
select is((select next_attempt_at > now() + interval '30 minutes' from email_deliveries where id = '33000000-0000-0000-0000-0000000000a2'), true, 'and keeps its own schedule');

-- a worker that died mid-send: the lease expires and the row is due again
update email_deliveries set next_attempt_at = now() - interval '1 second' where id = '33000000-0000-0000-0000-0000000000a1';
select is((select count(*)::int from fn_claim_email_deliveries(50)), 1, 'after the lease expires the row is claimable again');

-- limit is honoured, and clamped to at least 1
insert into email_deliveries (user_id, event_type, subject, body, next_attempt_at)
  select '33000000-0000-0000-0000-000000000001','t','bulk'||g,'b', now() - interval '1 minute' from generate_series(1,5) g;
select is((select count(*)::int from fn_claim_email_deliveries(3)), 3, 'the batch limit is honoured');
select is((select count(*)::int from fn_claim_email_deliveries(0)), 1, 'a limit of 0 is clamped to 1, never an unbounded claim');

-- constraints
select throws_ok($$ update email_deliveries set status='sent', sent_at=null where id='33000000-0000-0000-0000-0000000000a2' $$, '23514', null, 'a "sent" row must have a sent time');
select throws_ok($$ update email_deliveries set status='lost' where id='33000000-0000-0000-0000-0000000000a2' $$, '23514', null, 'only known statuses are allowed');

-- privileges
select set_config('app.current_user_id', '33000000-0000-0000-0000-000000000001', false);
set local role authenticated;
select throws_ok($$ select * from fn_claim_email_deliveries(10) $$, '42501', null, 'a logged-in user cannot claim deliveries');
select throws_ok($$ insert into email_deliveries (user_id,event_type,subject,body) values ('33000000-0000-0000-0000-000000000001','t','x','y') $$, '42501', null, 'nor write the queue');
select is((select count(*)::int from email_deliveries), 0, 'and an ordinary user sees none of it (it holds notification text for every user)');
reset role;
set local role anon;
select throws_ok($$ select count(*) from email_deliveries $$, '42501', null, 'anonymous has no access at all');
reset role;

select * from finish();
rollback;
