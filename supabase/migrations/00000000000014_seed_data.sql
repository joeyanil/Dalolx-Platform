-- 02_DATABASE_SPEC.md §15. Six non-owner roles (owner itself is never a `roles`
-- row — Invariant 1, see migration 0001's note).
insert into roles (key, label) values
  ('founder', 'Founder'),
  ('admin', 'Admin'),
  ('project_manager', 'Project Manager'),
  ('engineer', 'Engineer'),
  ('designer', 'Designer'),
  ('client', 'Client');

-- [RECOMMENDATION] Permission keys derived from the capability matrix in
-- Master Spec §3.3 — the spec describes capabilities per role in prose/table
-- form but does not enumerate literal `permissions.key` strings, so this list
-- is this blueprint's proposal, not a verbatim transcription. Confirm against
-- §3.3 line-by-line before Phase 2 ships; adjust freely, this table is exactly
-- the kind of thing meant to be edited without a schema change.
insert into permissions (key, description) values
  ('manage_projects', 'Move projects through the workflow, assign team members'),
  ('manage_quotes_contracts', 'Author and send quotes and contracts'),
  ('verify_payments', 'Verify or reject submitted client payments'),
  ('issue_refunds', 'Create refund records (always requires approved_by — Invariant 14)'),
  ('manage_milestones', 'Mark milestones delivered, manage deliverables'),
  ('manage_team', 'Invite team members, assign non-founder roles'),
  ('manage_founder_grants', 'Approve founder-tier role grants — owner only, see trg_founder_approval_required'),
  ('manage_content', 'Edit portfolio, testimonials, services, site content'),
  ('view_audit_logs', 'Read audit_logs (owner/founder only per RLS regardless of this key)'),
  ('manage_system_settings', 'Edit non-sensitive system_settings values'),
  ('manage_sensitive_settings', 'Edit is_sensitive=true system_settings values — owner only regardless of this key');

insert into role_permissions (role_id, permission_id)
select r.id, p.id from roles r cross join permissions p
where
  (r.key = 'founder') -- founders get every permission except manage_founder_grants/manage_sensitive_settings, which stay owner-gated by RLS/trigger regardless of any grant here
  or (r.key = 'admin' and p.key in ('manage_projects','manage_quotes_contracts','manage_milestones','manage_team','manage_content'))
  or (r.key = 'project_manager' and p.key in ('manage_projects','manage_quotes_contracts','manage_milestones'))
  or (r.key in ('engineer','designer') and p.key in ('manage_milestones'));
-- 'client' intentionally receives zero role_permissions rows — client
-- capability is entirely organization-scoped RLS (0013), never RBAC permission
-- keys, per Master Spec §3.3's own framing of clients as outside the RBAC matrix.

-- The Dalolx organization itself (kind='dalolx') — the founders' own "org" row,
-- distinct from every client organization, referenced nowhere as special-cased
-- application logic (it's just an organizations row like any other).
insert into organizations (name, kind, country) values ('Dalolx', 'dalolx', null);

-- [NEEDS DECISION -> resolved with placeholder defaults] no document proposes
-- concrete starting values for these thresholds (blueprint §9/§13 finding #9) —
-- these are reasonable MVP defaults, not derived from the spec, and should be
-- reviewed by the founders before Phase 11 launch, not left as-is by default.
insert into system_settings (key, value, is_sensitive) values
  ('default_deposit_percent', '50', false),
  ('on_hold_reminder_days', '[3, 7]', false),
  ('milestone_review_deadline_days', '5', false),
  ('rate_limit.login_attempts_per_15min', '5', true),
  ('rate_limit.registration_per_hour_per_ip', '3', true),
  ('rate_limit.password_reset_per_hour', '3', true),
  ('rate_limit.project_submission_per_day_per_org', '10', false),
  ('rate_limit.messages_per_minute', '30', false),
  ('rate_limit.file_upload_per_hour', '50', false);

-- ----------------------------------------------------------------------------
-- Owner bootstrap is DELIBERATELY NOT done here.
-- ----------------------------------------------------------------------------
-- Migrations run before any auth.users row exists. The correct sequence
-- (Phase 2 / Phase 11 runbook) is:
--   1. Joey registers a normal account through the real /register flow.
--   2. A one-time, manually-run statement (never re-run, never scripted into
--      CI) calls: select fn_grant_owner('<joey-user-id>'::uuid, null);
--   3. Confirm exactly one system_owners row exists afterward.
-- Baking a fabricated user_id into this migration would either fail (no
-- matching auth.users row yet) or, worse, silently succeed against the wrong
-- account in a later environment — Invariant 1 is too important to seed blind.
