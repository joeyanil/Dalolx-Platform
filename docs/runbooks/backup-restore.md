# Backup & Restore Runbook

Spec: `docs/architecture/11_AUDIT_BACKUP_RECOVERY_SPEC.md` §5–8. Targets: **RPO ≤ 24 h, RTO ≤ 48 h.**
Keep a copy of this file somewhere that does not depend on GitHub, Supabase or Cloudflare being up (spec §5: the
runbook must be reachable when the primary systems are not).

## 1. What is backed up, and how

| What | How | Where it lands | Encrypted with |
|---|---|---|---|
| Postgres `public` schema (data + schema + GRANT/REVOKE state) | `.github/workflows/backup.yml` → `scripts/backup/backup-db.sh`, daily 02:17 UTC | `<bucket>/db/<UTC timestamp>/public.dump.age` | `age` public key (private key offline) |
| Accounts: `auth.users`, `auth.identities` | same run | `<bucket>/db/<timestamp>/auth.dump.age` | same |
| R2 objects in `contract_legal/`, `payment_evidence/`, `milestone_deliverable/`, `final_deliverable/`, `portfolio_public/` | same workflow → `scripts/backup/backup-r2.sh` | `<bucket>/r2/…` (names **and** content encrypted) | rclone `crypt` (password + salt) |
| Code, migrations, this runbook | GitHub | — | branch protection on `main`, no force-push |
| Secrets | Cloudflare / Supabase / GitHub secret stores | see §6 | never in a repo |

Deliberately **not** backed up: sessions (users just log in again), `message_attachment/`
(disposable). `milestone_deliverable/` is backed up beyond the spec's minimum list, by owner decision
(Phase 11): clients are handed work-in-progress files that must stay recoverable. `portfolio_public/` is also backed up, by owner decision (Phase 13): the case-study images are published content.

Every run writes a **new** timestamped folder; nothing is overwritten, so you always have many versions.
`rclone copy` (not `sync`) is used for files, so a file deleted or corrupted in the primary bucket is **not**
propagated into the backup.

**Each run proves its own dump is restorable before uploading it**: it restores the dump into an empty scratch
Postgres and checks row counts and the security posture (RLS on every table, no public EXECUTE on definer
functions, audit-log triggers present). If that fails the job fails, nothing is uploaded, and a GitHub issue labelled
`backup-failure` is opened. Previous good backups stay untouched.

## 2. One-time setup (founder / owner actions)

1. **Destination account.** Create a bucket in an account that is *not* your primary Supabase or Cloudflare
   account (e.g. a separate Cloudflare account's R2, Backblaze B2, or AWS S3). Use a different login and a different
   MFA device from the primary accounts. This is the whole point of Invariant 18.
2. **Destination credentials: write-only.** Create an access key limited to *this bucket* with **read + write but
   no delete and no overwrite** if the provider supports it (B2 application key without `deleteFiles`; S3 policy
   allowing only `s3:PutObject`, `s3:GetObject`, `s3:ListBucket`). Turn on **bucket versioning / object lock** if
   offered. Reason: someone who steals the CI credentials must not be able to erase the backups.
3. **Retention.** Add a bucket lifecycle rule at the destination (not in CI): keep **30 daily versions**, and keep
   one per month for 12 months if the provider supports it. Pruning is done by the provider so CI never needs delete
   permission.
4. **Encryption key.** On a trusted machine, offline: `age-keygen -o dalolx-backup.key`. It prints a line
   `Public key: age1…`. Put **only that public key** in GitHub (`BACKUP_AGE_RECIPIENT`). Store `dalolx-backup.key`
   in **two** places that survive the loss of any one (e.g. a password manager *and* a printed/USB copy in a safe).
   **If this key is lost, every database backup is unreadable.** CI never has it.
5. **R2 file-encryption password.** Generate two long random strings → `BACKUP_CRYPT_PASSWORD` and
   `BACKUP_CRYPT_SALT`. Also store them in the same two places as the age key. Losing them makes the file backup
   unreadable.
6. **Primary R2 read-only token.** In Cloudflare, create an R2 API token with **Object Read only** on the primary
   bucket → `BACKUP_R2_READ_*`.
7. **Database credential.** `BACKUP_DATABASE_URL` = the direct (not transaction-pooled) Postgres connection string.
   Every table has `FORCE ROW LEVEL SECURITY`, so the connecting role must bypass RLS; Supabase's `postgres` role
   does. `pg_dump` **fails loudly** if RLS would hide rows (it never silently dumps less), and the scratch-restore
   count check would also catch it. *[Not verified against a live project — see §8.]*
8. **GitHub.** Create an environment named **`backup`** and put these secrets in it (not in `production`):
   `BACKUP_DATABASE_URL`, `BACKUP_AGE_RECIPIENT`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`,
   `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_R2_ACCOUNT_ID`, `BACKUP_R2_BUCKET_NAME`,
   `BACKUP_R2_READ_ACCESS_KEY_ID`, `BACKUP_R2_READ_SECRET_ACCESS_KEY`, `BACKUP_CRYPT_PASSWORD`, `BACKUP_CRYPT_SALT`.
   Then run the workflow once by hand (Actions → Backup → Run workflow) and check both jobs are green.

## 3. Checking that backups are healthy

- Actions → **Backup**: the last run is green and is < 26 h old. A red run opens a `backup-failure` issue.
- The destination bucket has a `db/<today>/` folder with `public.dump.age`, `auth.dump.age`, `manifest.json`.
- **Quarterly: run the restoration drill (§4)** with the real private key. A green workflow proves the dump was
  restorable at upload time; only the drill proves *you* can decrypt and restore it.

### Migration drift (Invariant 20)

The `drift` job in the same workflow compares production with what `supabase/migrations` produces from scratch: applied
versions vs files, the `public` schema's structure, and the security posture (RLS forced everywhere, no public EXECUTE on
definer functions). Read-only on production. A red run means someone changed production by hand, or a migration was
never applied. Fix by making the change a migration (or reverting the hand change), never by editing production again.
Run it by hand: `DATABASE_URL=… SCRATCH_URL=<empty db> scripts/check-migration-drift.sh`.
Not verified against a real Supabase project: its extra objects or default privileges could show up as differences on the
first run. If so, the diff is printed in full; decide each line, and add genuine platform noise to the script's filter.

## 4. Restoration drill (quarterly, and before launch)

Never restore into production to test. Use a **new, empty** database: a temporary Supabase project, or a local
Postgres 17.

```bash
# tools: psql, pg_restore, age, rclone, jq   (apt install postgresql-client age rclone jq)
export RESTORE_DATABASE_URL='postgresql://…'     # the EMPTY scratch database
export AGE_IDENTITY_FILE=/path/to/dalolx-backup.key
export BACKUP_S3_ENDPOINT=… BACKUP_S3_BUCKET=… BACKUP_S3_ACCESS_KEY_ID=… BACKUP_S3_SECRET_ACCESS_KEY=…
# optional: BACKUP_PATH=db/20261004T021700Z   (default: the newest)
export RESTORE_TARGET=scratch      # plain Postgres.  Use "supabase" for a fresh Supabase project (see §5)
scripts/verify-backup-restore.sh
```

It checks the files against the manifest checksums, decrypts, restores (accounts first so foreign keys resolve),
then checks row counts are at least what the source had and re-asserts the security posture. It prints
`RESTORE DRILL PASSED` or exits non-zero. It **refuses** to run if the target is not empty or equals
`DATABASE_URL`.

Record each drill (date, backup used, duration, result) in the table at the end of this file.

## 5. Real disaster: rebuilding production

Use when the production Supabase project is lost, corrupted or compromised. Order matters.

1. **Declare it.** Put the site in maintenance (Cloudflare: disable the Worker route or deploy a static notice).
   If compromise is suspected: rotate every secret in §6 *first*, then continue.
2. **New Supabase project** (same region). Do **not** run the migrations; the backup contains the schema.
3. **Restore into it** with `RESTORE_TARGET=supabase` and `RESTORE_DATABASE_URL` = the new project's direct
   connection string. This restores `public` completely and loads `auth.users` / `auth.identities` data-only into
   the project's existing auth tables with `session_replication_role=replica` (so row-level constraints do not block the
   load; Supabase's `postgres` role is not a superuser, so `--disable-triggers` is not used). Confirm `RESTORE DRILL PASSED`.
4. **Point the app at it**: update `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY` (GitHub `production` environment) and redeploy. Re-apply the Auth settings checklist
   (`docs/runbooks/launch-checklist.md` §2).
5. **Files.** If R2 was also lost, restore the critical categories (decrypts as it copies):
   ```bash
   export RCLONE_CONFIG_BK_TYPE=s3 RCLONE_CONFIG_BK_PROVIDER=Other RCLONE_CONFIG_BK_ENDPOINT=… \
          RCLONE_CONFIG_BK_ACCESS_KEY_ID=… RCLONE_CONFIG_BK_SECRET_ACCESS_KEY=… RCLONE_CONFIG_BK_NO_CHECK_BUCKET=true
   export RCLONE_CONFIG_CR_TYPE=crypt RCLONE_CONFIG_CR_REMOTE=bk:<backup-bucket>/r2
   export RCLONE_CONFIG_CR_PASSWORD="$(rclone obscure "$BACKUP_CRYPT_PASSWORD")"
   export RCLONE_CONFIG_CR_PASSWORD2="$(rclone obscure "$BACKUP_CRYPT_SALT")"
   # …plus RCLONE_CONFIG_NEWR2_* for the new primary bucket, with a WRITE token:
   rclone copy cr: newr2:<new-bucket>
   ```
   Then run the reconciliation job once (`POST /api/cron/orphan_reconciliation` with `Authorization: Bearer $CRON_SECRET`): it reports any
   `files` row whose object is still missing.
6. **Smoke test** a login, a project page, a file download, and a message send before lifting maintenance.
7. **After.** Users created after the last backup are lost (≤ 24 h by design). `audit_logs` will show the gap;
   write the incident into the audit trail and tell affected clients. Old sessions are already dead: the new project
   has a different JWT secret.

Smaller scenarios (spec §8): accidental deletion of rows → restore into a scratch project (§4) and copy the
rows back; one lost file → `rclone copy cr:<category>/<key> …` for that key.

## 6. Secrets recovery

Secrets live in the Cloudflare/Supabase/GitHub stores, never in the repo. If those stores are unavailable, they must
be recoverable from a **password manager shared by the founders**, with this inventory (names only here):
`SUPABASE_*`, `R2_*`, `RESEND_API_KEY`, `CRON_SECRET`, `NOTIFICATION_EMAIL_FROM`, `TURNSTILE_SECRET_KEY`, the
`BACKUP_*` set, and the **age private key**. Rotation order after a suspected leak: Supabase service-role key →
R2 keys → `CRON_SECRET` → Resend → backup credentials (not the age key unless it leaked; if it did, generate a new
pair, update `BACKUP_AGE_RECIPIENT`, and treat older backups as readable by the leaker).

## 7. What a restored database must satisfy

`scripts/backup/restore-checks.sql` runs automatically in every drill and every CI backup: RLS enabled **and forced**
on all public tables; no `SECURITY DEFINER` mutation function executable by `anon`/`authenticated`/`PUBLIC`
(Phase 10 F-4); audit-log immutability triggers present; `service_role` can still execute the server functions.
After a real restore also run the pgTAP files 23, 24, 25, 28 against the restored project.

## 8. Known limits (honest status)

- Verified in a sandbox against a local Postgres 16 and a local S3-compatible server (full cycle: dump → encrypt →
  upload → download → checksum → decrypt → restore → checks; plus tamper, wrong-key, non-empty-target and
  weakened-security negative cases).
- **Not verified:** a real Supabase project (`RESTORE_TARGET=supabase` and the data-only `auth` load; whether the
  `postgres` role dumps everything under forced RLS; Postgres 17 `pg_dump`), real Cloudflare R2, the GitHub workflow
  itself, and the provider-side bucket policy. The first real drill is therefore the production-verification of
  Phase 11.
- The `supabase` restore mode was exercised against a Supabase-SHAPED local database (auth tables and roles present, public
  empty) as a superuser. Whether Supabase's non-superuser `postgres` role may set `session_replication_role` is unverified; if
  that step is refused, load the auth rows another way (Supabase's documented data-only restore), then rerun the checks in §7.
- `auth` data-only restore assumes the new project's GoTrue schema has the same columns as the old (same Supabase
  era). If it does not, the drill fails loudly at the restore step rather than restoring partial accounts.

## Drill log

| Date | Backup used | Restored into | Result | By |
|---|---|---|---|---|
| _not yet performed on live infrastructure_ | | | | |
