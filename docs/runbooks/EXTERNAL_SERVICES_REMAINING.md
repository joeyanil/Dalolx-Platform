# What is still done by hand — four services, in order

The software is finished and verified in a sandbox. What remains needs a login the code does not have: **Supabase, Cloudflare, R2 and Resend**.
Do the sections in this order. Each step says exactly how to check it worked. This file only puts the existing runbooks in sequence; the detail lives there:

- `docs/runbooks/launch-checklist.md` — the full owner checklist (secrets, Auth settings, database, Cloudflare, backups, legal, business settings)
- `docs/runbooks/backup-restore.md` — backups and the restore drill
- `launch-checklist.md` §9 — what was and was not verified on real infrastructure

> Nothing here was tested against the real services. Treat the first deploy as the real test and watch each "Check" line.

---

## 0. Before you start (10 minutes)

1. A GitHub repository with the code and `main` protected (required review, no force-push).
2. Accounts at Supabase, Cloudflare (Workers + R2 on the same account), Resend, and a domain you control.
3. Write down these values as you create them; you will paste them into GitHub in step 5 (`launch-checklist.md` §1 has the full table):
   Supabase URL, anon key, service-role key, project ref, DB password, access token · R2 account id, key id, secret, bucket name · Resend API key · a long random `CRON_SECRET`.

## 1. Supabase (database and sign-in)

1. **Create the project.** Pick the region closest to your clients. Save the DB password.
2. **Auth settings** — set every row of the table in `launch-checklist.md` §2 (Confirm email ON, JWT expiry 3600 s or less, refresh-token rotation ON, minimum password 12, lowercase + uppercase + digits, Site URL = your production URL, redirect allow-list = production URL only, anonymous sign-ins OFF).
   *Check:* register a test client on the live site → you must receive a verification email, and you must NOT be able to log in before clicking it.
3. **Custom SMTP** (Authentication → SMTP): use Resend's SMTP details from section 4 below. Without it Supabase's own mailer only reaches project members.
   *Check:* "Forgot password" for a normal address delivers an email within a minute.
4. **Apply the migrations.** They run from GitHub, not by hand: merge to `main`, `deploy.yml` links the project (needs the `SUPABASE_PROJECT_REF` variable, step 5) and applies migrations **0001–0062** in order.
   *Check (SQL editor):* `select count(*) from supabase_migrations.schema_migrations;` → **62**.
5. **Lock the SQL editor.** Restrict the SQL editor / DDL to read-only for everyone except the owner (Invariant 20).
6. **Create the owner.** Follow the bootstrap steps in `launch-checklist.md` §3 / the owner runbook; then sign in and open Owner → Settings.
7. **After the first Cloudflare deploy (section 2):** run `select * from job_runs order by started_at desc limit 10;`
   *Check:* four job names appear after the first 15 minutes: `orphan_reconciliation`, `on_hold_reminders`, `milestone_reminders`, `email_retry`, each `succeeded`.

## 2. Cloudflare (the website and the scheduled jobs)

1. **Secrets and variables** — create the GitHub environment `production` and fill the table in `launch-checklist.md` §1 (secrets named `APP_…`, variables `APP_URL`, `CONTACT_EMAIL`, `CLOUDFLARE_WORKER_HOSTNAME`, `TURNSTILE_SITE_KEY`, and `SUPABASE_PROJECT_REF`).
2. **Deploy** — merge to `main`; `deploy.yml` builds and deploys the Worker, then smoke-tests `/api/health`.
   *Check:* `curl https://<your-host>/api/health` → `{"status":"ok", ...}`.
3. **Cron Trigger** — the schedule `*/15 * * * *` is in `wrangler.jsonc`.
   *Check:* Cloudflare dashboard → the Worker → Triggers shows it. Then run it once by hand:
   `curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://<your-host>/api/cron/dispatch` → JSON listing the four jobs.
4. **Custom domain** — attach your domain to the Worker, then set `APP_URL` to it and redeploy. Put the same URL in Supabase's Site URL.
5. **Keep Cloudflare in front** of the Worker so the `CF-Connecting-IP` header always exists. Without it the per-IP limits (sign-up, public form) are skipped.
6. **Turnstile** (do this LAST, after the browser pass in `launch-checklist.md` §6): create a Turnstile widget for your domain, set `TURNSTILE_SITE_KEY` (variable) and `APP_TURNSTILE_SECRET_KEY` (secret), redeploy.
   *Check:* the public contact form shows the challenge; a submit without it is refused.

## 3. R2 (file storage)

1. **Create ONE bucket and keep it private.** Do not enable the public `r2.dev` URL and do not attach a public custom domain. Public case-study images are streamed by the app itself (`/api/public-media/…`), so no public bucket or CDN domain is needed.
2. **Create an API token** scoped to that single bucket (Object Read & Write). Put the account id, key id, secret and bucket name into the `APP_R2_*` secrets.
3. **CORS rule** (bucket → Settings → CORS policy) — browsers upload straight to R2 with a presigned `PUT`, which needs this:
   ```json
   [{
     "AllowedOrigins": ["https://<your-domain>"],
     "AllowedMethods": ["PUT"],
     "AllowedHeaders": ["content-type"],
     "ExposeHeaders": [],
     "MaxAgeSeconds": 3600
   }]
   ```
   Use your real domain (no `*`). If you test from a preview URL, add that origin too and remove it afterwards.
   *Check:* as a client, upload a small PNG on a project → the progress completes and the file appears in the list. A browser console error mentioning CORS means this rule is wrong.
4. **Backup bucket + lifecycle** — create the second (backup) bucket and the `backup` GitHub environment exactly as `backup-restore.md` §2 says; then run the Backup workflow once and do the first restore drill (§4 there).
   `portfolio_public/` (case-study images) is included in the backup by owner decision, so nothing extra is needed.
5. *Check the whole pipeline:* sign in as the owner → Team → Portfolio → upload an image to a case study → open the public case-study page in a private window → the image shows, and its address starts with your own domain (never an `r2.cloudflarestorage.com` link).

## 4. Resend (email)

1. **Add and verify your sending domain** (Resend → Domains). Add the DNS records Resend shows at your DNS host: **SPF**, **DKIM**, and a **DMARC** record (start with `v=DMARC1; p=none; rua=mailto:<you>`; tighten later).
   *Check:* the domain shows "Verified" in Resend.
2. **API key** — create a key restricted to sending; save it as `APP_RESEND_API_KEY`. Set `APP_NOTIFICATION_EMAIL_FROM` to an address on the verified domain (e.g. `Dalolx <notifications@yourdomain>`).
3. **SMTP for Supabase Auth** — in Resend create SMTP credentials and paste them into Supabase (step 1.3).
4. **Send a test** — in the live app, trigger one notification that emails (for example, submit a support request as a client and check the team gets the alert, or have a team member reply).
   *Check (SQL):* `select status, count(*) from email_deliveries group by 1;` → rows are `sent`. A row stuck at `failed` means Resend refused it (wrong from-address or unverified domain).

---

## 5. Final click-through (30 minutes, once)

Do `launch-checklist.md` §6 (browser pass with the real CSP) and §7 (legal documents), then open each new page from Phase 13 once and check it works with real data:

| Page | Role | What to do |
|---|---|---|
| Project → "Share your feedback" | client (completed project) | send feedback with the box unticked, then a second project with it ticked |
| Team → Portfolio | founder/owner | publish the ticked testimonial; write a case study with a cover image; check `/portfolio` |
| Project → Tasks | team | create, assign, move and finish a task |
| Team → Clients | founder/owner | suspend and reinstate a test client; confirm the login message stays generic |
| Messages → New message | client and team | start a one-to-one chat with an assigned team member |
| Project → Timeline / "Your project team" | client | the timeline shows "Dalolx team", never a person's name or an internal reason |
| Support (client) and Team → Support | both | send a request; assign, reply and resolve it; the client sees the reply |
| Support (client), after a reply | client | click "Send a follow-up" on the resolved request, then "Close request" on it (closing is final) |
| Project → "Your feedback" after withdrawing | client, then founder | click "Allow publishing again"; the founder gets a notification and must publish it again |

Setting added in Phase 13 (editable later in Owner → Settings, no redeploy): `rate_limit.support_requests_per_day_per_user` (default 5).

**Nothing else remains in code.** If a step above fails, the "Check" line tells you which service to look at.
