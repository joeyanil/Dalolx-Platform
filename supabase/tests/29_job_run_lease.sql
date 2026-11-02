-- pgTAP test: job-runner lease (Phase 11, migration 0044; 01_SYSTEM_ARCHITECTURE.md §7 idempotence).
begin;
select plan(11);

create temp table lease_ids(label text primary key, run_id uuid);
grant select, insert on lease_ids to public;

insert into lease_ids select 'first', fn_acquire_job_lease('probe_job', 30);
select isnt((select run_id from lease_ids where label = 'first'), null, 'first caller acquires the lease and gets a run id');
select is((select status from job_runs where id = (select run_id from lease_ids where label = 'first')), 'running', 'and the row is recorded as running');

select is(fn_acquire_job_lease('probe_job', 30), null, 'a second caller while the first is still running gets NULL (no overlap)');
select is((select count(*)::int from job_runs where job_type = 'probe_job'), 1, 'and no second row was written');
select isnt(fn_acquire_job_lease('other_probe_job', 30), null, 'a different job type is independent of the lease');

-- finishing frees the lease
update job_runs set status = 'succeeded', finished_at = now() where job_type = 'probe_job';
select isnt(fn_acquire_job_lease('probe_job', 30), null, 'after the run finishes, the next caller can acquire again');

-- a crashed run (still "running", older than the lease) is reaped, not wedged forever
update job_runs set status = 'succeeded', finished_at = now() where job_type = 'probe_job' and status = 'running';
insert into job_runs (job_type, status, started_at) values ('stuck_job', 'running', now() - interval '3 hours');
select isnt(fn_acquire_job_lease('stuck_job', 30), null, 'a run stuck past its lease is closed out and the lease is re-acquired');
select is((select status from job_runs where job_type = 'stuck_job' and started_at < now() - interval '2 hours'), 'failed', 'the stuck row is marked failed');
select matches((select error from job_runs where job_type = 'stuck_job' and status = 'failed'), 'lease expired', 'with an explanatory error');

select throws_ok($$ select fn_acquire_job_lease('', 30) $$, '22023', null, 'an empty job type is rejected');

set local role authenticated;
select throws_ok($$ select fn_acquire_job_lease('probe_job', 30) $$, '42501', null, 'a logged-in user cannot take or probe job leases — server only');
reset role;

select * from finish();
rollback;
