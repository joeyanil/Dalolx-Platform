-- Phase 2 (auth/RBAC/owner). Two independent, narrowly-scoped additions,
-- both surfaced by zero-trust re-verification against the actual schema
-- rather than trusting prior session notes.
--
-- ============================================================================
-- 1. audit_logs.retention_class — a real, provable gap in an earlier,
--    already-"complete" phase (Phase 1/database) that this phase's own work
--    depends on. 00_MASTER_PLATFORM_SPEC.md §6.10's canonical audit_logs
--    schema has always listed
--      `retention_class ∈ {critical, financial, security, operational}`
--    and 00_SYSTEM_INVARIANTS.md Invariant 1 requires a `critical`-class
--    audit event on any system_owners change; 03_API_CONTRACTS.md §12 repeats
--    the same requirement for POST /api/system-owners/transfer. The table as
--    it actually exists (0010) never had this column — there was nowhere to
--    record "critical" at all. Per this repo's own authority order (spec is
--    law; if code disagrees with spec, fix the code, via a migration, per
--    PHASE_GATE_PROTOCOL.md's narrow exception for a defect an in-progress
--    phase's own work depends on) this adds exactly that column — not the
--    sibling `result`/`previous_value`/`new_value` columns the same spec line
--    also lists, since nothing in Phase 2's own scope depends on those; they
--    remain a flagged, un-fixed gap for whichever phase's DoD actually needs
--    them (see CONTINUATION_HANDOFF.md's Phase 1 row).
--
--    NOT NULL with a default rather than nullable: every existing call site
--    of writeAuditEvent() (src/server/audit/log.ts) across every phase
--    already built keeps working unchanged, defaulting to 'operational' —
--    the least-sensitive class, matching what most of those events actually
--    are, and this migration does not touch any of those call sites. Only
--    the two Phase-2-owned ownership-transfer routes are updated (in the
--    same commit as this migration) to pass 'critical' explicitly.
-- ============================================================================
alter table audit_logs
  add column retention_class text not null default 'operational'
    check (retention_class in ('critical', 'financial', 'security', 'operational'));

comment on column audit_logs.retention_class is
  'Master Spec §6.10 / 11_AUDIT_BACKUP_RECOVERY_SPEC.md §2 retention tier. '
  'Not yet read by any retention/backup job — that job is Phase 11 scope. '
  'Populated correctly now so Phase 11 has real data to filter on later '
  'rather than inheriting a second silent gap on top of the first.';

-- ============================================================================
-- 2. rate_limit.login_attempts_per_15min_per_ip — 04_AUTH_SECURITY_SPEC.md §1
--    requires login to be "rate-limited per IP and per account" as two
--    genuinely separate dimensions (one IP hammering many accounts vs. one
--    account hammered from many IPs are different attacks with different
--    correct responses). Only a per-account key
--    (`rate_limit.login_attempts_per_15min`, seeded 0014) existed. This adds
--    the missing per-IP counterpart; src/server/rate-limit/limiter.ts reads
--    both. is_sensitive=true for the same reason every other rate_limit.* row
--    already is (0014) — these are the kind of value 04 §6 treats as a
--    "security setting."
-- ============================================================================
insert into system_settings (key, value, is_sensitive) values
  ('rate_limit.login_attempts_per_15min_per_ip', '20', true)
on conflict (key) do nothing;
