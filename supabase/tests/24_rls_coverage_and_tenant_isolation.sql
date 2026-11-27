-- pgTAP test: RLS coverage + tenant isolation across EVERY client-facing table
-- (Phase 10 — 12_TESTING_ACCEPTANCE_SPEC.md §2.6 and §3 "RLS testing"; Invariant 3).
-- 02_tenant_isolation.sql only ever exercised `projects`. Here, a member of Org A only is
-- connected as the REAL `authenticated` role and must see (a) at least one of its OWN rows in
-- each table (positive control — proves the fixture and the role can read at all, so a "0 rows"
-- result is a real denial and not an empty table) and (b) ZERO of Org B's rows.
begin;
select plan(5 + 2 * 21 + 7);

-- ---- structural: nothing is exposed without RLS --------------------------------------------
select is_empty(
  $$ select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace
       and c.relkind in ('r','p') and not (c.relrowsecurity and c.relforcerowsecurity) $$,
  'every public table has row-level security ENABLED and FORCED'
);
select is_empty(
  $$ select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('v','m')
       and c.relname not in ('tap_funky', 'pg_all_foreign_keys')   -- pgTAP's own helper views (absent on a real project)
       and not coalesce(c.reloptions @> array['security_invoker=true'], false) $$,
  'no public view/materialized view can bypass RLS (all would need security_invoker)'
);
select is_empty(
  $$ select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p')
       and not exists (select 1 from pg_policy p where p.polrelid = c.oid)
       and c.relname <> 'reauthentication_tokens' $$,
  'every public table has at least one policy - the ONLY policy-less (deny-all) table is reauthentication_tokens'
);
select is(
  (select count(*)::int from pg_policy p join pg_class c on c.oid = p.polrelid
     where c.relname = 'reauthentication_tokens' and c.relnamespace = 'public'::regnamespace),
  0, 'reauthentication_tokens has no policy at all: with RLS forced that is deny-all, only service_role can touch it'
);
select is(
  (select count(*)::int from pg_policy p join pg_class c on c.oid = p.polrelid
     where c.relname = 'audit_logs' and p.polcmd in ('w', 'd')),
  0, 'audit_logs has no UPDATE or DELETE policy for any role (Invariant 11)'
);

-- ---- fixture: two complete tenants ---------------------------------------------------------
-- id scheme 24xx…: ...a = Org A side, ...b = Org B side.
insert into auth.users (id, email) values
  ('24000000-0000-0000-0000-00000000000a', 'a-client@test'),
  ('24000000-0000-0000-0000-00000000000b', 'b-client@test'),
  ('24000000-0000-0000-0000-00000000000c', 'team@test');
insert into profiles (id, full_name) values
  ('24000000-0000-0000-0000-00000000000a', 'A Client'), ('24000000-0000-0000-0000-00000000000b', 'B Client'),
  ('24000000-0000-0000-0000-00000000000c', 'Team') on conflict do nothing
  on conflict (id) do update set full_name = excluded.full_name;
insert into organizations (id, name, kind) values
  ('24000000-0000-0000-0000-0000000000a1', 'Org A', 'client'), ('24000000-0000-0000-0000-0000000000b1', 'Org B', 'client');
insert into organization_members (organization_id, user_id, org_role) values
  ('24000000-0000-0000-0000-0000000000a1', '24000000-0000-0000-0000-00000000000a', 'org_admin'),
  ('24000000-0000-0000-0000-0000000000b1', '24000000-0000-0000-0000-00000000000b', 'org_admin');
insert into client_contacts (organization_id, name, email) values
  ('24000000-0000-0000-0000-0000000000a1', 'A', 'a@x.test'), ('24000000-0000-0000-0000-0000000000b1', 'B', 'b@x.test');
insert into client_profiles (organization_id) values
  ('24000000-0000-0000-0000-0000000000a1'), ('24000000-0000-0000-0000-0000000000b1');
insert into organization_invitations (organization_id, email, org_role, invited_by) values
  ('24000000-0000-0000-0000-0000000000a1', 'ia@x.test', 'project_contact', '24000000-0000-0000-0000-00000000000a'),
  ('24000000-0000-0000-0000-0000000000b1', 'ib@x.test', 'project_contact', '24000000-0000-0000-0000-00000000000b');
insert into projects (id, organization_id, title, status, commercial_model, delivery_model) values
  ('24000000-0000-0000-0000-0000000000c1', '24000000-0000-0000-0000-0000000000a1', 'Project A', 'submitted', 'fixed_project', 'build_and_handoff'),
  ('24000000-0000-0000-0000-0000000000c2', '24000000-0000-0000-0000-0000000000b1', 'Project B', 'submitted', 'fixed_project', 'build_and_handoff');
insert into project_requirements (project_id) values
  ('24000000-0000-0000-0000-0000000000c1'), ('24000000-0000-0000-0000-0000000000c2');
insert into project_tasks (project_id, title) values
  ('24000000-0000-0000-0000-0000000000c1', 'ta'), ('24000000-0000-0000-0000-0000000000c2', 'tb');
insert into quotes (id, project_id) values
  ('24000000-0000-0000-0000-0000000000d1', '24000000-0000-0000-0000-0000000000c1'),
  ('24000000-0000-0000-0000-0000000000d2', '24000000-0000-0000-0000-0000000000c2');
insert into quote_versions (quote_id, version_number, subtotal, total, currency, created_by) values
  ('24000000-0000-0000-0000-0000000000d1', 1, 100, 100, 'USD', '24000000-0000-0000-0000-00000000000c'),
  ('24000000-0000-0000-0000-0000000000d2', 1, 200, 200, 'USD', '24000000-0000-0000-0000-00000000000c');
insert into contracts (id, project_id) values
  ('24000000-0000-0000-0000-0000000000e1', '24000000-0000-0000-0000-0000000000c1'),
  ('24000000-0000-0000-0000-0000000000e2', '24000000-0000-0000-0000-0000000000c2');
insert into contract_versions (contract_id, version_number, document_hash) values
  ('24000000-0000-0000-0000-0000000000e1', 1, 'ha'), ('24000000-0000-0000-0000-0000000000e2', 1, 'hb');
insert into milestones (project_id, title, amount, sequence) values
  ('24000000-0000-0000-0000-0000000000c1', 'ma', 50, 1), ('24000000-0000-0000-0000-0000000000c2', 'mb', 50, 1);
insert into invoices (id, project_id, amount, currency) values
  ('24000000-0000-0000-0000-0000000000ad', '24000000-0000-0000-0000-0000000000c1', 50, 'USD'),
  ('24000000-0000-0000-0000-0000000000bd', '24000000-0000-0000-0000-0000000000c2', 50, 'USD');
insert into files (id, storage_key, category, uploaded_by) values
  ('24000000-0000-0000-0000-0000000000f1', 'ka', 'payment_evidence', '24000000-0000-0000-0000-00000000000a'),
  ('24000000-0000-0000-0000-0000000000f2', 'kb', 'payment_evidence', '24000000-0000-0000-0000-00000000000b');
insert into file_access (file_id, grantee_organization_id, granted_by) values
  ('24000000-0000-0000-0000-0000000000f1', '24000000-0000-0000-0000-0000000000a1', '24000000-0000-0000-0000-00000000000c'),
  ('24000000-0000-0000-0000-0000000000f2', '24000000-0000-0000-0000-0000000000b1', '24000000-0000-0000-0000-00000000000c');
insert into payments (id, organization_id, amount, currency, method, status, submitted_by) values
  ('24000000-0000-0000-0000-0000000000a9', '24000000-0000-0000-0000-0000000000a1', 50, 'USD', 'cbe', 'submitted', '24000000-0000-0000-0000-00000000000a'),
  ('24000000-0000-0000-0000-0000000000b9', '24000000-0000-0000-0000-0000000000b1', 50, 'USD', 'cbe', 'submitted', '24000000-0000-0000-0000-00000000000b');
insert into payment_proofs (payment_id, screenshot_file_id, transaction_reference, amount_claimed, method, transaction_datetime) values
  ('24000000-0000-0000-0000-0000000000a9', '24000000-0000-0000-0000-0000000000f1', 'ra', 50, 'cbe', now()),
  ('24000000-0000-0000-0000-0000000000b9', '24000000-0000-0000-0000-0000000000f2', 'rb', 50, 'cbe', now());
insert into payment_allocations (payment_id, invoice_id, amount) values
  ('24000000-0000-0000-0000-0000000000a9', '24000000-0000-0000-0000-0000000000ad', 10),
  ('24000000-0000-0000-0000-0000000000b9', '24000000-0000-0000-0000-0000000000bd', 10);
insert into disputes (project_id, opened_by, reason) values
  ('24000000-0000-0000-0000-0000000000c1', '24000000-0000-0000-0000-00000000000a', 'ra'),
  ('24000000-0000-0000-0000-0000000000c2', '24000000-0000-0000-0000-00000000000b', 'rb');
insert into change_requests (project_id, requested_by, description) values
  ('24000000-0000-0000-0000-0000000000c1', '24000000-0000-0000-0000-00000000000a', 'da'),
  ('24000000-0000-0000-0000-0000000000c2', '24000000-0000-0000-0000-00000000000b', 'db');
-- project conversations are auto-created by trigger on project insert (11_messaging.sql)
insert into messages (conversation_id, sender_id, client_message_id, body)
  select id, '24000000-0000-0000-0000-00000000000a', 'seed-a', 'A secret' from conversations where project_id = '24000000-0000-0000-0000-0000000000c1';
insert into messages (conversation_id, sender_id, client_message_id, body)
  select id, '24000000-0000-0000-0000-00000000000b', 'seed-b', 'B secret' from conversations where project_id = '24000000-0000-0000-0000-0000000000c2';
insert into notification_events (id, event_type, entity_type, entity_id, priority) values
  ('24000000-0000-0000-0000-0000000000a8', 't', 'project', '24000000-0000-0000-0000-0000000000c1', 'important');
insert into notifications (user_id, notification_event_id, title) values
  ('24000000-0000-0000-0000-00000000000a', '24000000-0000-0000-0000-0000000000a8', 'for A'),
  ('24000000-0000-0000-0000-00000000000b', '24000000-0000-0000-0000-0000000000a8', 'for B');
insert into notification_preferences (user_id, event_type, channel, enabled) values
  ('24000000-0000-0000-0000-00000000000a', 't', 'email', true), ('24000000-0000-0000-0000-00000000000b', 't', 'email', true);
insert into security_events (user_id, event_type) values
  ('24000000-0000-0000-0000-00000000000a', 'login'), ('24000000-0000-0000-0000-00000000000b', 'login');

-- counting helper, INVOKER rights (so it runs under the caller's RLS); explicit grant is needed
-- because new functions are no longer executable by authenticated by default (migration 0038).
create function public.zz_cnt(t text, col text, val uuid) returns int language plpgsql as $$
declare n int; begin execute format('select count(*) from public.%I where %I = $1', t, col) into n using val; return n; end $$;
grant execute on function public.zz_cnt(text, text, uuid) to authenticated;

-- ---- as an Org A member ONLY ---------------------------------------------------------------
set session authorization authenticated;
select set_config('app.current_user_id', '24000000-0000-0000-0000-00000000000a', false);

-- (table, column, own value, other tenant's value). `projectConv` handled separately below.
with probes(t, col, own, other) as (values
  ('organizations',        'id',              '24000000-0000-0000-0000-0000000000a1'::uuid, '24000000-0000-0000-0000-0000000000b1'::uuid),
  ('organization_members', 'organization_id', '24000000-0000-0000-0000-0000000000a1', '24000000-0000-0000-0000-0000000000b1'),
  ('organization_invitations','organization_id','24000000-0000-0000-0000-0000000000a1','24000000-0000-0000-0000-0000000000b1'),
  ('client_contacts',      'organization_id', '24000000-0000-0000-0000-0000000000a1', '24000000-0000-0000-0000-0000000000b1'),
  ('client_profiles',      'organization_id', '24000000-0000-0000-0000-0000000000a1', '24000000-0000-0000-0000-0000000000b1'),
  ('projects',             'organization_id', '24000000-0000-0000-0000-0000000000a1', '24000000-0000-0000-0000-0000000000b1'),
  ('project_requirements', 'project_id',      '24000000-0000-0000-0000-0000000000c1', '24000000-0000-0000-0000-0000000000c2'),
  ('quotes',               'project_id',      '24000000-0000-0000-0000-0000000000c1', '24000000-0000-0000-0000-0000000000c2'),
  ('quote_versions',       'quote_id',        '24000000-0000-0000-0000-0000000000d1', '24000000-0000-0000-0000-0000000000d2'),
  ('contracts',            'project_id',      '24000000-0000-0000-0000-0000000000c1', '24000000-0000-0000-0000-0000000000c2'),
  ('contract_versions',    'contract_id',     '24000000-0000-0000-0000-0000000000e1', '24000000-0000-0000-0000-0000000000e2'),
  ('milestones',           'project_id',      '24000000-0000-0000-0000-0000000000c1', '24000000-0000-0000-0000-0000000000c2'),
  ('invoices',             'project_id',      '24000000-0000-0000-0000-0000000000c1', '24000000-0000-0000-0000-0000000000c2'),
  ('payments',             'organization_id', '24000000-0000-0000-0000-0000000000a1', '24000000-0000-0000-0000-0000000000b1'),
  ('payment_proofs',       'payment_id',      '24000000-0000-0000-0000-0000000000a9', '24000000-0000-0000-0000-0000000000b9'),
  ('payment_allocations',  'payment_id',      '24000000-0000-0000-0000-0000000000a9', '24000000-0000-0000-0000-0000000000b9'),
  ('disputes',             'project_id',      '24000000-0000-0000-0000-0000000000c1', '24000000-0000-0000-0000-0000000000c2'),
  ('change_requests',      'project_id',      '24000000-0000-0000-0000-0000000000c1', '24000000-0000-0000-0000-0000000000c2'),
  ('files',                'id',              '24000000-0000-0000-0000-0000000000f1', '24000000-0000-0000-0000-0000000000f2'),
  ('file_access',          'file_id',         '24000000-0000-0000-0000-0000000000f1', '24000000-0000-0000-0000-0000000000f2'),
  ('notifications',        'user_id',         '24000000-0000-0000-0000-00000000000a', '24000000-0000-0000-0000-00000000000b')
)
select ok(zz_cnt(t, col, own) >= 1, format('%s: an Org A member CAN see their own rows (positive control)', t)) from probes
union all
select ok(zz_cnt(t, col, other) = 0, format('%s: an Org A member sees ZERO of Org B''s rows', t)) from probes;

-- tables with no direct id column to probe on: messages, security_events, notification_preferences
select is((select count(*)::int from messages where body = 'B secret'), 0, 'messages: Org B''s message body is invisible to an Org A member');
select is((select count(*)::int from messages where body = 'A secret'), 1, 'messages: Org A member sees their own project message (positive control)');
select is((select count(*)::int from security_events where user_id = '24000000-0000-0000-0000-00000000000b'), 0, 'security_events: another user''s security trail is invisible');
select is((select count(*)::int from notification_preferences where user_id = '24000000-0000-0000-0000-00000000000b'), 0, 'notification_preferences: another user''s preferences are invisible');
select is((select count(*)::int from conversations where project_id = '24000000-0000-0000-0000-0000000000c2'), 0, 'conversations: Org B''s project conversation is invisible');

-- project_tasks is internal (Master Spec: "not client-visible by default"; policy = fn_is_team()):
-- a client must see NONE, not even their own project's.
select is((select count(*)::int from project_tasks), 0, 'project_tasks: internal-only, a client sees zero tasks even on their own project');

-- by-ID access is denied too (the §2.6 "requests Org B's project ... by ID" shape), not just list queries
select is((select count(*)::int from projects where id = '24000000-0000-0000-0000-0000000000c2'), 0, 'direct lookup of Org B''s project by id returns nothing');
reset session authorization;

select * from finish();
rollback;
