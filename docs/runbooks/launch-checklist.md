# Launch Checklist (owner actions)

Everything here needs a login the code does not have. Items are in order; do not skip ahead. Companion runbook:
`docs/runbooks/backup-restore.md`. Status of each item against what was actually verified is in §9.

## 1. GitHub: secrets and variables

**Environment `production`** (used by `deploy.yml`)

| Name | Kind | What it is |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | secret | Workers deploy + secret-write on this account only |
| `SUPABASE_ACCESS_TOKEN` | secret | Supabase personal access token |
| `SUPABASE_DB_PASSWORD` | secret | the project's database password |
| `APP_NEXT_PUBLIC_SUPABASE_URL`, `APP_NEXT_PUBLIC_SUPABASE_ANON_KEY` | secret | public by design (RLS protects data) |
| `APP_SUPABASE_SERVICE_ROLE_KEY` | secret | **server only**; bypasses RLS |
| `APP_R2_ACCOUNT_ID`, `APP_R2_ACCESS_KEY_ID`, `APP_R2_SECRET_ACCESS_KEY`, `APP_R2_BUCKET_NAME` | secret | R2 S3-API credentials, scoped to the one bucket |
| `APP_RESEND_API_KEY`, `APP_NOTIFICATION_EMAIL_FROM` | secret | notification email |
| `APP_CRON_SECRET` | secret | long random string; the Worker's scheduled run and manual job calls use it |
| `APP_TURNSTILE_SECRET_KEY` | secret | optional until launch (§6) |
| `SUPABASE_PROJECT_REF` | **variable** (new in Phase 11) | the project reference id, needed by `supabase link` |
| `APP_URL`, `TURNSTILE_SITE_KEY`, `CONTACT_EMAIL`, `CONTACT_EMAIL_SECONDARY`, `CLOUDFLARE_WORKER_HOSTNAME` | variable | |

**Environment `backup`**: the 12 secrets listed in `backup-restore.md` §2. Keep it separate from `production`
(Invariant 19). Protect `main` (required reviews, no force-push) and restrict who can edit environments.

## 2. Supabase Auth settings (dashboard only; no `config.toml` exists, so these are not versioned)

| Setting | Value | Why |
|---|---|---|
| Confirm email | **ON** | the app assumes unverified accounts cannot log in |
| Secure password change | **ON** | mitigates F-9: a stolen session cannot silently rotate the password |
| JWT expiry | **3600 s (1 h)** or shorter | shortens the life of a stolen token; refresh tokens keep users signed in |
| Refresh-token rotation | **ON** | a replayed refresh token is detected |
| Minimum password length | **12** | matches `src/validation/auth.ts` |
| Password requirements | **lowercase + uppercase + digits** | matches the same file; do not set a policy the app's form would not enforce |
| Leaked-password protection | ON if your plan has it | |
| Site URL | the production URL | |
| Redirect URL allow-list | production URL only, no wildcards | prevents token redirection to other hosts |
| **Custom SMTP** | **configure it (e.g. Resend SMTP)** | Supabase's built-in mailer is heavily rate-limited and sends only to project members, so real customers would not receive verification or reset emails |
| Anonymous sign-ins | OFF | |

## 3. Database

1. Merge to `main`: `deploy.yml` links the project and applies migrations **0001–0062** in order. Migrations
   0049–0054 are Phase 12 (email queue, milestone reminders, org profile, disputes, client write-surface lockdown,
   last-`org_admin` guard); **0055–0062 are Phase 13** (testimonials, portfolio media, task board, client suspension,
   direct-message picker, project timeline/team card, support requests, then support close + testimonial re-consent). Run the whole pgTAP suite in CI before merging
   (46 files / 827 assertions at this checkpoint).
2. **Do not run `supabase test db --linked` against production.** It installs pgTAP *after* the migrations, which
   (migration 0038) breaks the tests, and tests do not belong on production. Production's security posture is checked
   read-only by the `drift` job instead (§5 of `backup-restore.md`): RLS forced everywhere, no public EXECUTE on definer
   functions, schema equals the migrations. CI runs the full pgTAP suite with pgTAP installed first.
3. In the Supabase dashboard restrict the SQL editor / DDL to read-only for everyone but the owner (Invariant 20).

## 4. Cloudflare

1. After the first deploy, confirm the Cron Trigger `*/15 * * * *` shows on the Worker.
2. Trigger once by hand and read the result:
   `curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://<host>/api/cron/dispatch`
   (a first run executes all FOUR jobs: `orphan_reconciliation`, `on_hold_reminders`, `milestone_reminders`, `email_retry`). Then `select * from job_runs order by started_at desc`.
3. Cloudflare must be in front of the Worker so `CF-Connecting-IP` is always set. Without it, the IP-keyed limits
   (sign-up, public form) are skipped (R-3). On Workers the header is always present.

## 5. Backups: `backup-restore.md` §2, then run the workflow once and do the first restore drill (§4 there).

## 6. Browser pass with the real CSP, then Turnstile

The Content-Security-Policy is **enforcing** (set in `src/middleware.ts`). Open every page type once as each role and
watch the browser console for `Refused to ...` messages: public site (home, services, legal, contact form), register,
login, client dashboard (project, milestone, files upload/download, messages), team dashboard (including the new
hold/resume control), owner dashboard (content editor, settings). Fix any violation before launch. Then set
`TURNSTILE_SITE_KEY` + `APP_TURNSTILE_SECRET_KEY` and redeploy: the server skips the challenge only while the secret is unset.

## 7. Legal documents

All ten are hidden `[PENDING — LEGAL]` v1 placeholders, so sign-up works now. When your lawyer's text is ready, publish it from
Owner → Content. The first published Terms of Service and Privacy Policy become required: new sign-ups tick a checkbox and
every existing user sees a blocking prompt at next load. For later edits, tick **material change** only when rights or
obligations change. Published versions cannot be edited, only replaced. The four project documents (payment, refund,
scope-change, IP) are recorded against a project when its client accepts the agreement.

## 8. Business settings (all changeable later in Owner → Settings; no redeploy)

| Setting | Value chosen |
|---|---|
| Default deposit | 50 % (applied when a quote leaves it blank) |
| Milestone review period | 7 days |
| On-hold reminders | day 2, 5, 10 (reminder; second reminder + team flag; manual-decision request) |
| Rate limits | login 5 / 15 min per account (20 per network); sign-up 3 / h; password reset 3 / h; public form 5 / day; messages 30 / min; uploads 50 / h |

## 9. What has and has not been verified

Verified in a sandbox (Postgres 16 with the whole pgTAP suite, a local S3 server, local `workerd`, the full unit suite, an offline production build and the bundle-secret audit).
**Not** verified on live infrastructure: Supabase Auth behaviour and settings, real R2, Resend delivery, the GitHub workflows
running on GitHub, the drift check against a real Supabase project (platform objects may add differences on the first run),
the browser pass, and the backup destination. The first real backup, drill and drift run are therefore the production
verification of the backup and migration tooling.

## 7. Phase 12 launch decisions to confirm on the day

- **Message reactions are OFF** (`src/lib/features.ts`, `FEATURES.messageReactions = false`). Check: in a thread, hovering a message offers no emoji
  picker, and `curl -X POST https://<host>/api/messages/<id>/reactions` answers `404` even when signed in.
- **The public site is always dark** (no theme toggle). Dashboards keep their own light/dark preference.
- **Setting `milestone_review_reminder_lead_days`** (owner settings): how many days before a milestone's review deadline the client is reminded.
  Confirm the value (the seeded default is used until you change it) and that the `milestone_reminders` job shows in `job_runs`.
- **Email**: send yourself a real verification email and a notification email from production; then check `email_deliveries` has the rows with status
  `sent`. A row stuck at `failed` means Resend rejected it (the old code silently ignored that).
- **Motion**: open the home page on a phone and a laptop. The 3D mark should appear within a few seconds and never block scrolling; with the OS
  "reduce motion" setting on, only the static logo shows.
- `SUPABASE_PROJECT_REF` must be set as an Actions **variable** before the first deploy (`supabase link` needs it).
- Run `npm run test:browser` against a production build before pointing the domain (it needs a Chromium and, offline, a mocked-fonts build; see tests/browser/run.sh). The real-device check of the 3D hero (a mid-range phone) is still a human task.

## 10. Phase 13: new pages to click through once, and the one new setting

The ordered, per-service hand-work is in `docs/runbooks/EXTERNAL_SERVICES_REMAINING.md` (start there). Pages that did not exist before and
should be opened once with real data: client "Share your feedback" card; Team → Portfolio (testimonials + case-study editor with images);
project Tasks card; Team → Clients (suspend / reinstate); Messages → New message; client project Timeline and "Your project team";
client Support and Team → Support. New setting: `rate_limit.support_requests_per_day_per_user` (default 5, Owner → Settings).
Notification types added to everyone's email preferences: new client feedback, changes to published feedback, tasks assigned, new support
requests, replies to support requests.

