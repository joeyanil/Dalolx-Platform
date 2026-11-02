-- Phase 11: remove a seeded setting that nothing reads.
-- `rate_limit.project_submission_per_day_per_org` (seeded in 0014) was superseded by
-- `rate_limit.public_intake_per_day_per_ip` (0037) and no code has ever read it, so it showed in the admin settings
-- screen as a knob that changes nothing. Removed on the owners' decision. Deleting a row nothing references is safe to
-- apply before or after the matching application release.
delete from system_settings where key = 'rate_limit.project_submission_per_day_per_org';
