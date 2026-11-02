-- Phase 9 (public site): the /contact intake form posts to the unauthenticated
-- POST /api/projects, which writes organizations + client_contacts + projects +
-- project_requirements through the admin client. It had no abuse control.
-- This seeds the per-IP daily ceiling that route now enforces via checkRateLimit().
-- Same posture as every other rate_limit.* key in 0014: a bare JSON number,
-- adjustable by the founder (is_sensitive = false), never hard-coded in app code.
insert into system_settings (key, value, is_sensitive)
values ('rate_limit.public_intake_per_day_per_ip', '5', false)
on conflict (key) do nothing;
