-- ============================================================================
-- Phase 12 — close the direct-write doors a logged-in (or anonymous) client has through the database API.
--
-- Zero-trust review: every privileged action in this platform is meant to go through a server route + a definer function (Invariants
-- 2-4, 14). But Row-Level Security INSERT/UPDATE policies written in Phase 1 still let an ordinary client write to tables directly
-- with just their own session. Tested by attacking the live schema as a real client (supabase/tests/37_client_write_surface.sql):
--
--   * change_requests   a client could insert a change request with status 'approved' (fabricated scope approval)
--   * files             a client could insert a file row already 'active' with a storage key of their choosing, or UPDATE their
--                       own pending file to 'active' / repoint its storage_key — skipping upload validation entirely
--   * milestone_reviews / revision_requests   fabricated review/revision evidence without any state change
--   * organizations     ANYONE, even not logged in (anon had INSERT), could create organizations, including kind 'dalolx'
--   * organization_members   an org_admin could insert ANY user id straight into their org, bypassing the invitation flow
--   * profiles          every column was updatable (anonymized_at, id, created_at), and a self-insert policy existed
--   * payments          an inserted 'submitted' payment did not have to name the submitter or leave verification fields empty
--   * project_requirements   a client could rewrite the agreed requirements after the contract was accepted
--
-- Each legitimate path is unaffected: the upload route, project/organization creation, registration and every state change use the
-- service role or a definer function, and the routes that DO write as the user (change request, payment submit, profile, org role) are
-- kept, with their policies narrowed to exactly what the route sends. Additive/restrictive only; no data changes.
-- ============================================================================

-- change_requests: a client may only SUBMIT a pending request in their own name; deciding is the team's (change_requests_decide).
drop policy change_requests_insert on change_requests;
create policy change_requests_insert on change_requests for insert with check (
  fn_is_project_accessible(project_id)
  and requested_by = auth.uid()
  and status = 'pending'
  and decided_by is null and decided_at is null
);

-- files: written only by the server (upload-url, complete, delete all use the admin client).
drop policy files_insert on files;
drop policy files_update on files;
revoke insert, update, delete on files from authenticated, anon;

-- milestone_reviews / revision_requests: written only inside fn_respond_to_milestone and friends.
drop policy milestone_reviews_insert on milestone_reviews;
drop policy revision_requests_insert on revision_requests;
revoke insert, update, delete on milestone_reviews from authenticated, anon;
revoke insert, update, delete on revision_requests from authenticated, anon;

-- organizations: created by the server (public intake / registration) only. anon must not touch it at all.
drop policy organizations_insert on organizations;
revoke insert, update, delete, truncate on organizations from anon;

-- organization_members: invitations are accepted through fn_accept_*_invitation; a client org_admin may still CHANGE ROLES through
-- organization_members_role_update (the role route, with its last-admin guard), but may not insert arbitrary users.
drop policy organization_members_write on organization_members;
create policy organization_members_write on organization_members for insert with check (fn_is_team());

-- profiles: the user edits ONLY their display fields. Rows are created by the server at registration.
drop policy profiles_self_insert on profiles;
revoke insert on profiles from authenticated, anon;
revoke update on profiles from authenticated;
grant update (full_name, display_name, avatar_url, phone, locale, updated_at) on profiles to authenticated;

-- payments: a submitted payment must name its submitter and arrive unverified.
drop policy payments_insert on payments;
create policy payments_insert on payments for insert with check (
  fn_is_org_member(organization_id)
  and status = 'submitted'
  and submitted_by = auth.uid()
  and verified_at is null and verified_by is null and rejected_reason is null
);

-- project_requirements: the team edits freely; a client only while the project is still being scoped (before a quote is accepted).
-- (Reads are unchanged: project_requirements_read.) The app itself writes requirements only with the admin client.
drop policy project_requirements_write on project_requirements;
create policy project_requirements_write on project_requirements for all
  using (fn_is_team() or (fn_is_project_accessible(project_id)
         and exists (select 1 from projects p where p.id = project_id and p.status in ('submitted', 'under_review', 'consultation'))))
  with check (fn_is_team() or (fn_is_project_accessible(project_id)
         and exists (select 1 from projects p where p.id = project_id and p.status in ('submitted', 'under_review', 'consultation'))));
