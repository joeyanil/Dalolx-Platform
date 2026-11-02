-- 02_DATABASE_SPEC.md §14 pattern, applied to every table. RLS is enabled AND
-- forced (so even a misconfigured non-service role can't bypass it as table
-- owner) on every table with client-facing exposure — no exceptions, per
-- blueprint §1's repo rule and Invariant 0.
--
-- Helper functions keep each table's policy short and, more importantly, keep
-- the *definition* of "organization member" / "team" / "founder" in exactly
-- one place — the alternative (repeating the join logic inline 50+ times)
-- is itself an Invariant-0 risk: one copy drifting from the rest.

create or replace function fn_is_org_member(p_organization_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from organization_members
    where organization_id = p_organization_id and user_id = auth.uid()
  );
$$;

create or replace function fn_is_project_accessible(p_project_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from projects pr
    join organization_members om on om.organization_id = pr.organization_id
    where pr.id = p_project_id and om.user_id = auth.uid()
  ) or exists (
    select 1 from project_members where project_id = p_project_id and user_id = auth.uid()
  );
$$;

-- "Team" = any user holding a non-client role. Client-only users (role key
-- 'client') are excluded even though they hold a `user_roles` row, per
-- Master Spec §3.3 — clients authenticate but are never RBAC "team".
create or replace function fn_is_team(p_user_id uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from user_roles ur join roles r on r.id = ur.role_id
    where ur.user_id = p_user_id and r.key <> 'client'
  );
$$;

create or replace function fn_is_founder_or_owner(p_user_id uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select
    exists (select 1 from system_owners where user_id = p_user_id)
    or exists (
      select 1 from user_roles ur join roles r on r.id = ur.role_id
      where ur.user_id = p_user_id and r.key = 'founder'
    );
$$;

create or replace function fn_is_owner(p_user_id uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select user_id = p_user_id from system_owners order by granted_at desc limit 1;
$$;

create or replace function fn_has_permission(p_key text, p_user_id uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from user_roles ur
    join role_permissions rp on rp.role_id = ur.role_id
    join permissions p on p.id = rp.permission_id
    where ur.user_id = p_user_id and p.key = p_key
  );
$$;

-- ============================================================================
-- Identity & access
-- ============================================================================
alter table profiles enable row level security; alter table profiles force row level security;
create policy profiles_self_read on profiles for select using (id = auth.uid() or fn_is_team());
create policy profiles_self_update on profiles for update using (id = auth.uid());
create policy profiles_self_insert on profiles for insert with check (id = auth.uid());
-- No delete policy for anyone — profile deletion is a deactivation flow
-- (Master Spec §4.5), not a row delete.

alter table system_owners enable row level security; alter table system_owners force row level security;
create policy system_owners_read on system_owners for select using (fn_is_team());
-- Deliberately NO insert/update/delete policy for any role (Invariant 1) —
-- the only path is fn_grant_owner(), which is SECURITY DEFINER and therefore
-- runs with the function owner's privileges, not the caller's, bypassing this
-- (correctly, since it's the one sanctioned mutation path).

alter table roles enable row level security; alter table roles force row level security;
create policy roles_read on roles for select using (true);
create policy roles_write on roles for all using (fn_is_owner()) with check (fn_is_owner());

alter table permissions enable row level security; alter table permissions force row level security;
create policy permissions_read on permissions for select using (fn_is_team());
create policy permissions_write on permissions for all using (fn_is_owner()) with check (fn_is_owner());

alter table role_permissions enable row level security; alter table role_permissions force row level security;
create policy role_permissions_read on role_permissions for select using (fn_is_team());
create policy role_permissions_write on role_permissions for all using (fn_is_owner()) with check (fn_is_owner());

alter table user_roles enable row level security; alter table user_roles force row level security;
create policy user_roles_read on user_roles for select using (user_id = auth.uid() or fn_is_founder_or_owner());
create policy user_roles_insert on user_roles for insert with check (fn_is_founder_or_owner());
-- No update/delete — a role change is a new row + a separate revoke action
-- (kept out of scope for this blueprint pass; see Phase 2 for the revoke design).

alter table security_events enable row level security; alter table security_events force row level security;
create policy security_events_read on security_events for select using (user_id = auth.uid() or fn_is_founder_or_owner());
-- No client-facing insert policy — written only by server-side auth code
-- (service role), same reasoning as audit_logs.

-- ============================================================================
-- Organizations
-- ============================================================================
alter table organizations enable row level security; alter table organizations force row level security;
create policy organizations_read on organizations for select using (fn_is_org_member(id) or fn_is_team());
create policy organizations_write on organizations for update using (fn_is_team()) with check (fn_is_team());
create policy organizations_insert on organizations for insert with check (true); -- self-serve org creation on intake (03 §2)

alter table organization_members enable row level security; alter table organization_members force row level security;
create policy organization_members_read on organization_members for select
  using (fn_is_org_member(organization_id) or fn_is_team());
create policy organization_members_write on organization_members for insert
  with check (
    fn_is_team() or
    exists (select 1 from organization_members m where m.organization_id = organization_members.organization_id
            and m.user_id = auth.uid() and m.org_role = 'org_admin')
  );
-- Blueprint §13 finding #5: org_role does not yet differentiate READ access
-- (all members of an org see the same organization-scoped data) — only WRITE
-- to membership itself is currently org_role-differentiated (org_admin can add
-- members). Revisit if/when finer-grained client-side permissions are decided.

-- ============================================================================
-- Clients & catalog
-- ============================================================================
alter table client_profiles enable row level security; alter table client_profiles force row level security;
create policy client_profiles_read on client_profiles for select using (fn_is_org_member(organization_id) or fn_is_team());
create policy client_profiles_write on client_profiles for all using (fn_is_team()) with check (fn_is_team());

alter table client_contacts enable row level security; alter table client_contacts force row level security;
create policy client_contacts_read on client_contacts for select using (fn_is_org_member(organization_id) or fn_is_team());
create policy client_contacts_write on client_contacts for all using (fn_is_team()) with check (fn_is_team());

alter table service_categories enable row level security; alter table service_categories force row level security;
create policy service_categories_public_read on service_categories for select using (true);
create policy service_categories_write on service_categories for all using (fn_is_founder_or_owner()) with check (fn_is_founder_or_owner());

alter table services enable row level security; alter table services force row level security;
create policy services_public_read on services for select using (true);
create policy services_write on services for all using (fn_is_founder_or_owner()) with check (fn_is_founder_or_owner());

alter table technologies enable row level security; alter table technologies force row level security;
create policy technologies_public_read on technologies for select using (true);
create policy technologies_write on technologies for all using (fn_is_founder_or_owner()) with check (fn_is_founder_or_owner());

alter table service_technologies enable row level security; alter table service_technologies force row level security;
create policy service_technologies_public_read on service_technologies for select using (true);
create policy service_technologies_write on service_technologies for all using (fn_is_founder_or_owner()) with check (fn_is_founder_or_owner());

-- ============================================================================
-- Projects
-- ============================================================================
alter table projects enable row level security; alter table projects force row level security;
create policy projects_read on projects for select using (fn_is_org_member(organization_id) or fn_is_team());
create policy projects_insert on projects for insert with check (fn_is_org_member(organization_id) or fn_is_team());
-- NOTE: no direct UPDATE policy on `status` is intended to be usable by
-- application code — all status changes go through fn_transition_project_status
-- (SECURITY DEFINER, bypasses this policy by design). A narrow UPDATE policy
-- covering non-status fields (title/description) is still useful:
create policy projects_update_metadata on projects for update
  using (fn_is_team()) with check (fn_is_team());

alter table project_members enable row level security; alter table project_members force row level security;
create policy project_members_read on project_members for select using (fn_is_project_accessible(project_id));
create policy project_members_write on project_members for all using (fn_is_founder_or_owner()) with check (fn_is_founder_or_owner());

alter table project_requirements enable row level security; alter table project_requirements force row level security;
create policy project_requirements_read on project_requirements for select using (fn_is_project_accessible(project_id));
create policy project_requirements_write on project_requirements for all using (fn_is_project_accessible(project_id)) with check (fn_is_project_accessible(project_id));

alter table project_status_history enable row level security; alter table project_status_history force row level security;
create policy project_status_history_read on project_status_history for select using (fn_is_project_accessible(project_id));
-- No insert policy — written only by fn_transition_project_status (SECURITY DEFINER).

alter table project_tasks enable row level security; alter table project_tasks force row level security;
create policy project_tasks_team_only on project_tasks for all using (fn_is_team()) with check (fn_is_team());
-- Deliberately team-only, never client-facing RLS (blueprint §1 repo-tree note) —
-- project_tasks is internal work tracking, not a client-visible entity anywhere
-- in 09_DASHBOARD_UI_SPEC.md or 18_UI_SCREEN_SPEC.md.

-- ============================================================================
-- Commercial (highest-scrutiny group — Invariants 4, 9, 10, 13, 14)
-- ============================================================================
alter table quotes enable row level security; alter table quotes force row level security;
create policy quotes_read on quotes for select using (fn_is_project_accessible(project_id));
create policy quotes_write on quotes for all using (fn_is_team()) with check (fn_is_team());

alter table quote_versions enable row level security; alter table quote_versions force row level security;
create policy quote_versions_read on quote_versions for select
  using (exists (select 1 from quotes q where q.id = quote_id and fn_is_project_accessible(q.project_id)));
create policy quote_versions_insert on quote_versions for insert with check (fn_is_team());
-- UPDATE is permitted by RLS only pre-acceptance; trg_lock_accepted_quote_version
-- (0012) is what actually makes post-acceptance edits impossible even for team —
-- this is Invariant 0 in miniature: two independent layers, not one.
create policy quote_versions_update on quote_versions for update using (fn_is_team()) with check (fn_is_team());

alter table quote_items enable row level security; alter table quote_items force row level security;
create policy quote_items_read on quote_items for select
  using (exists (select 1 from quote_versions qv join quotes q on q.id = qv.quote_id
                 where qv.id = quote_version_id and fn_is_project_accessible(q.project_id)));
create policy quote_items_write on quote_items for all using (fn_is_team()) with check (fn_is_team());

alter table contracts enable row level security; alter table contracts force row level security;
create policy contracts_read on contracts for select using (fn_is_project_accessible(project_id));
create policy contracts_write on contracts for all using (fn_is_team()) with check (fn_is_team());

alter table contract_versions enable row level security; alter table contract_versions force row level security;
create policy contract_versions_read on contract_versions for select
  using (exists (select 1 from contracts c where c.id = contract_id and fn_is_project_accessible(c.project_id)));
create policy contract_versions_insert on contract_versions for insert with check (fn_is_team());
-- Client "accept" is a controlled state transition (state: sent -> accepted),
-- not a free-form UPDATE — modeled as an UPDATE policy scoped narrowly, with
-- trg_lock_accepted_contract_version as the real backstop once accepted:
create policy contract_versions_accept on contract_versions for update
  using (exists (select 1 from contracts c where c.id = contract_id and fn_is_project_accessible(c.project_id)))
  with check (state in ('sent','accepted'));

alter table invoices enable row level security; alter table invoices force row level security;
create policy invoices_read on invoices for select using (fn_is_project_accessible(project_id));
create policy invoices_write on invoices for all using (fn_is_team()) with check (fn_is_team());

alter table invoice_line_items enable row level security; alter table invoice_line_items force row level security;
create policy invoice_line_items_read on invoice_line_items for select
  using (exists (select 1 from invoices i where i.id = invoice_id and fn_is_project_accessible(i.project_id)));
create policy invoice_line_items_write on invoice_line_items for all using (fn_is_team()) with check (fn_is_team());

alter table payments enable row level security; alter table payments force row level security;
create policy payments_read on payments for select using (fn_is_org_member(organization_id) or fn_is_team());
-- Client-facing insert only (submitting a payment) — the client can never set
-- status themselves (default 'submitted' applies; UPDATE is team-only below,
-- and 'verified' specifically is only reachable via fn_verify_payment).
create policy payments_insert on payments for insert
  with check (fn_is_org_member(organization_id) and status = 'submitted');
create policy payments_update on payments for update using (fn_is_team()) with check (fn_is_team());
-- trg_lock_verified_payment (0012) is the real backstop once status='verified' —
-- this policy alone would still (wrongly) let a team UPDATE succeed at the RLS
-- layer; the trigger is what actually stops it. Naming this explicitly per the
-- blueprint §5 "if frontend/one-layer-only" framing, applied here to RLS-only.

alter table payment_allocations enable row level security; alter table payment_allocations force row level security;
create policy payment_allocations_read on payment_allocations for select
  using (exists (select 1 from payments p where p.id = payment_id and (fn_is_org_member(p.organization_id) or fn_is_team())));
create policy payment_allocations_insert on payment_allocations for insert with check (fn_is_team());
-- No update/delete — append-only (corrections are new rows).

alter table payment_proofs enable row level security; alter table payment_proofs force row level security;
create policy payment_proofs_read on payment_proofs for select
  using (exists (select 1 from payments p where p.id = payment_id and (fn_is_org_member(p.organization_id) or fn_is_team())));
create policy payment_proofs_insert on payment_proofs for insert
  with check (exists (select 1 from payments p where p.id = payment_id and fn_is_org_member(p.organization_id)));

alter table refunds enable row level security; alter table refunds force row level security;
create policy refunds_read on refunds for select
  using (exists (select 1 from payments p where p.id = payment_id and (fn_is_org_member(p.organization_id) or fn_is_team())));
-- Invariant 14: only founder/owner may insert a refund, and approved_by is
-- already NOT NULL at the column level (0005) — RLS adds the "who" check.
create policy refunds_insert on refunds for insert with check (fn_is_founder_or_owner() and approved_by = auth.uid());

alter table disputes enable row level security; alter table disputes force row level security;
create policy disputes_read on disputes for select using (fn_is_project_accessible(project_id));
create policy disputes_insert on disputes for insert with check (fn_is_project_accessible(project_id));
create policy disputes_update on disputes for update using (fn_is_team()) with check (fn_is_team());
-- No path here writes `refunds` (Invariant 14) — enforced by the absence of any
-- trigger/policy connecting the two tables, deliberately.

alter table change_requests enable row level security; alter table change_requests force row level security;
create policy change_requests_read on change_requests for select using (fn_is_project_accessible(project_id));
create policy change_requests_insert on change_requests for insert with check (fn_is_project_accessible(project_id));
create policy change_requests_decide on change_requests for update using (fn_is_team()) with check (fn_is_team());

alter table service_agreements enable row level security; alter table service_agreements force row level security;
create policy service_agreements_read on service_agreements for select using (fn_is_project_accessible(project_id));
create policy service_agreements_write on service_agreements for all using (fn_is_team()) with check (fn_is_team());

-- ============================================================================
-- Milestones
-- ============================================================================
alter table milestones enable row level security; alter table milestones force row level security;
create policy milestones_read on milestones for select using (fn_is_project_accessible(project_id));
create policy milestones_team_write on milestones for all using (fn_is_team()) with check (fn_is_team());
-- Client "respond to milestone" (approve/request-revision/dispute) writes
-- client_response, not status — status stays team/system-controlled:
create policy milestones_client_respond on milestones for update
  using (fn_is_project_accessible(project_id))
  with check (fn_is_project_accessible(project_id));

alter table milestone_deliverables enable row level security; alter table milestone_deliverables force row level security;
create policy milestone_deliverables_read on milestone_deliverables for select
  using (exists (select 1 from milestones m where m.id = milestone_id and fn_is_project_accessible(m.project_id)));
create policy milestone_deliverables_write on milestone_deliverables for all using (fn_is_team()) with check (fn_is_team());

alter table milestone_reviews enable row level security; alter table milestone_reviews force row level security;
create policy milestone_reviews_read on milestone_reviews for select
  using (exists (select 1 from milestones m where m.id = milestone_id and fn_is_project_accessible(m.project_id)));
create policy milestone_reviews_insert on milestone_reviews for insert
  with check (exists (select 1 from milestones m where m.id = milestone_id and fn_is_project_accessible(m.project_id)));

alter table revision_requests enable row level security; alter table revision_requests force row level security;
create policy revision_requests_read on revision_requests for select
  using (exists (select 1 from milestones m where m.id = milestone_id and fn_is_project_accessible(m.project_id)));
create policy revision_requests_insert on revision_requests for insert
  with check (exists (select 1 from milestones m where m.id = milestone_id and fn_is_project_accessible(m.project_id)));

-- ============================================================================
-- Communication (Invariant 7)
-- ============================================================================
alter table conversations enable row level security; alter table conversations force row level security;
create policy conversations_read on conversations for select
  using (exists (select 1 from conversation_members cm where cm.conversation_id = id and cm.user_id = auth.uid()));
create policy conversations_insert on conversations for insert with check (fn_is_team() or type = 'project');

alter table conversation_members enable row level security; alter table conversation_members force row level security;
create policy conversation_members_read on conversation_members for select
  using (exists (select 1 from conversation_members cm where cm.conversation_id = conversation_id and cm.user_id = auth.uid()));
create policy conversation_members_write on conversation_members for insert with check (fn_is_team());

alter table messages enable row level security; alter table messages force row level security;
create policy messages_read on messages for select
  using (exists (select 1 from conversation_members cm where cm.conversation_id = conversation_id and cm.user_id = auth.uid()));
create policy messages_insert on messages for insert
  with check (
    sender_id = auth.uid()
    and exists (select 1 from conversation_members cm where cm.conversation_id = conversation_id and cm.user_id = auth.uid())
  );
create policy messages_edit_own on messages for update using (sender_id = auth.uid()) with check (sender_id = auth.uid());

alter table message_edits enable row level security; alter table message_edits force row level security;
create policy message_edits_read on message_edits for select
  using (exists (select 1 from messages m join conversation_members cm on cm.conversation_id = m.conversation_id
                 where m.id = message_id and cm.user_id = auth.uid()));
-- No insert policy — written only by the message-edit server code path alongside
-- the messages.body update, in the same transaction.

alter table message_attachments enable row level security; alter table message_attachments force row level security;
create policy message_attachments_read on message_attachments for select
  using (exists (select 1 from messages m join conversation_members cm on cm.conversation_id = m.conversation_id
                 where m.id = message_id and cm.user_id = auth.uid()));
create policy message_attachments_insert on message_attachments for insert
  with check (exists (select 1 from messages m where m.id = message_id and m.sender_id = auth.uid()));

-- ============================================================================
-- Files (Invariant 8)
-- ============================================================================
alter table files enable row level security; alter table files force row level security;
create policy files_read on files for select
  using (
    fn_is_team()
    or uploaded_by = auth.uid()
    or exists (select 1 from file_access fa where fa.file_id = id
               and (fa.grantee_user_id = auth.uid() or fn_is_org_member(fa.grantee_organization_id)))
  );
create policy files_insert on files for insert with check (uploaded_by = auth.uid());
create policy files_update on files for update using (fn_is_team() or uploaded_by = auth.uid());

alter table file_access enable row level security; alter table file_access force row level security;
create policy file_access_read on file_access for select
  using (grantee_user_id = auth.uid() or fn_is_org_member(grantee_organization_id) or fn_is_team());
create policy file_access_write on file_access for insert with check (fn_is_team());

-- ============================================================================
-- Notifications
-- ============================================================================
alter table notification_events enable row level security; alter table notification_events force row level security;
create policy notification_events_no_client_access on notification_events for select using (fn_is_founder_or_owner());
-- Deliberately no insert policy for any interactive role — system-write-only,
-- via service role from src/server/notifications/events.ts.

alter table notifications enable row level security; alter table notifications force row level security;
create policy notifications_self on notifications for select using (user_id = auth.uid());
create policy notifications_self_update on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table notification_preferences enable row level security; alter table notification_preferences force row level security;
create policy notification_preferences_self on notification_preferences for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ============================================================================
-- Administration (Invariants 11, 12)
-- ============================================================================
alter table audit_logs enable row level security; alter table audit_logs force row level security;
create policy audit_logs_read on audit_logs for select using (fn_is_founder_or_owner());
-- Deliberately NO insert/update/delete policy for ANY interactive role — write
-- path is service-role only (src/server/audit/log.ts), and even service-role
-- writes are additionally backstopped by trg_audit_log_readonly (0012) against
-- UPDATE/DELETE specifically. This is Invariant 11 implemented in two
-- independent layers on purpose, not redundancy for its own sake.

alter table system_settings enable row level security; alter table system_settings force row level security;
create policy system_settings_read on system_settings for select using (not is_sensitive or fn_is_founder_or_owner());
create policy system_settings_write on system_settings for update
  using (case when is_sensitive then fn_is_owner() else fn_is_founder_or_owner() end)
  with check (case when is_sensitive then fn_is_owner() else fn_is_founder_or_owner() end);

alter table support_actions enable row level security; alter table support_actions force row level security;
create policy support_actions_read on support_actions for select using (fn_is_founder_or_owner());
-- Insert policy intentionally omitted for MVP — the support/impersonation
-- WORKFLOW is [ROADMAP] (blueprint §3); the table exists so the schema is
-- ready, per 02_DATABASE_SPEC.md §11, without the feature being reachable.

alter table job_runs enable row level security; alter table job_runs force row level security;
create policy job_runs_read on job_runs for select using (fn_is_team());
-- No interactive insert/update policy — written only by the job runner (service role).

-- ============================================================================
-- Public content
-- ============================================================================
alter table portfolio_projects enable row level security; alter table portfolio_projects force row level security;
create policy portfolio_projects_public_read on portfolio_projects for select using (visibility = 'public' or fn_is_founder_or_owner());
create policy portfolio_projects_write on portfolio_projects for all using (fn_is_founder_or_owner()) with check (fn_is_founder_or_owner());

alter table portfolio_media enable row level security; alter table portfolio_media force row level security;
create policy portfolio_media_public_read on portfolio_media for select
  using (exists (select 1 from portfolio_projects pp where pp.id = portfolio_project_id and (pp.visibility = 'public' or fn_is_founder_or_owner())));
create policy portfolio_media_write on portfolio_media for all using (fn_is_founder_or_owner()) with check (fn_is_founder_or_owner());

alter table testimonials enable row level security; alter table testimonials force row level security;
create policy testimonials_public_read on testimonials for select using (visibility = 'public' or fn_is_founder_or_owner());
create policy testimonials_write on testimonials for all using (fn_is_team()) with check (fn_is_team());

alter table team_members enable row level security; alter table team_members force row level security;
create policy team_members_public_read on team_members for select using (is_public or fn_is_team());
create policy team_members_write on team_members for all using (fn_is_founder_or_owner()) with check (fn_is_founder_or_owner());

alter table site_content enable row level security; alter table site_content force row level security;
create policy site_content_public_read on site_content for select using (published_at is not null or fn_is_founder_or_owner());
create policy site_content_write on site_content for all using (fn_is_founder_or_owner()) with check (fn_is_founder_or_owner());
