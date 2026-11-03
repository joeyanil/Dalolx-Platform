-- 0063: restore the table privileges the whole security design assumes.
--
-- WHY: migrations 0001-0062 were written and tested (pgTAP) against Supabase's long-standing default privileges, under which every
-- table created in `public` is automatically granted SELECT/INSERT/UPDATE/DELETE to anon, authenticated and service_role, and
-- the migrations then REVOKE selectively (column-level lockdowns, server-only tables, ...). On projects where that default is
-- no longer applied (production here shows new-table defaults of only TRUNCATE/REFERENCES/TRIGGER/MAINTAIN), every table was
-- created with NO read/write privilege for those roles, so the app could not read or write anything (every service-role write and
-- every signed-in page failed with "permission denied").
--
-- WHAT: (1) grant the standard privileges on all existing tables and sequences, and make them the default for tables the
-- later migrations create; (2) REPLAY, in their original order and verbatim, every table-level GRANT/REVOKE from migrations
-- 0001-0062, so the result is exactly the intended, tightened design. Replaying is idempotent, so a database that already had the
-- standard defaults (local `supabase start`) ends in the same state.
-- SAFE TO GRANT BROADLY because every table has row level security enabled AND forced (verified: 67/67), which is what actually
-- decides which rows a role can touch; the REVOKEs below remove write access wholesale from tables only the server may write.

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to anon, authenticated, service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;

alter default privileges for role postgres in schema public grant select, insert, update, delete on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant usage, select on sequences to anon, authenticated, service_role;

-- ---- replay of the original table-level privilege statements, in migration order ----

-- from 00000000000015_column_privilege_lockdown.sql
revoke update on projects from authenticated;
grant update (title, description) on projects to authenticated;
revoke update on payments from authenticated;
revoke update on quote_versions from authenticated;
revoke update on contract_versions from authenticated;
revoke update on quotes from authenticated;
revoke update on contracts from authenticated;
revoke update on milestones from authenticated;
revoke update on invoices from authenticated;
revoke update on disputes from authenticated;
revoke update on change_requests from authenticated;
revoke update on projects, payments, quote_versions, contract_versions, quotes, contracts, milestones, invoices, disputes, change_requests from anon;

-- from 00000000000016_secure_transition_table.sql
revoke insert, update, delete on project_status_transitions from authenticated, anon;
grant select on project_status_transitions to authenticated;

-- from 00000000000018_invitations.sql
revoke insert, update, delete on invitations from authenticated, anon;

-- from 00000000000019_reauthentication.sql
revoke select, insert, update, delete on reauthentication_tokens from authenticated, anon;

-- from 00000000000031_organization_member_management.sql
revoke update on organization_members from authenticated;
grant update (org_role) on organization_members to authenticated;
revoke insert, update, delete on organization_invitations from authenticated, anon;

-- from 00000000000048_legal_acceptance.sql
revoke insert, update, delete, truncate on legal_acceptances from anon, authenticated;
revoke all on legal_acceptances from anon;

-- from 00000000000049_email_deliveries.sql
revoke insert, update, delete, truncate on email_deliveries from anon, authenticated;
revoke all on email_deliveries from anon;

-- from 00000000000052_dispute_lifecycle.sql
revoke insert, update, delete on disputes from authenticated;

-- from 00000000000053_client_write_surface_lockdown.sql
revoke insert, update, delete on files from authenticated, anon;
revoke insert, update, delete on milestone_reviews from authenticated, anon;
revoke insert, update, delete on revision_requests from authenticated, anon;
revoke insert, update, delete, truncate on organizations from anon;
revoke insert on profiles from authenticated, anon;
revoke update on profiles from authenticated;
grant update (full_name, display_name, avatar_url, phone, locale, updated_at) on profiles to authenticated;

-- from 00000000000055_testimonials_lifecycle.sql
revoke insert, update, delete on testimonials from authenticated, anon;

-- from 00000000000056_portfolio_media.sql
revoke insert, update, delete on portfolio_media from authenticated, anon;

-- from 00000000000057_task_board.sql
revoke insert, update, delete on project_tasks from authenticated, anon;

-- from 00000000000061_support_requests.sql
revoke insert, update, delete on support_requests from authenticated, anon;
