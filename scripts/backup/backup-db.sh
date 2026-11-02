#!/usr/bin/env bash
# Encrypted Postgres export to the independent backup destination (Invariant 18; 11_AUDIT_BACKUP_RECOVERY_SPEC.md §5).
#
#   needs: pg_dump (major version >= the server's), psql, age, rclone
#   env:   DATABASE_URL (direct/session connection string, read access), AGE_RECIPIENT (age PUBLIC key — the
#          matching private key is held offline and never touches CI), BACKUP_S3_* (see rclone-env.sh)
#          SCRATCH_RESTORE_URL (optional but set in CI) — an EMPTY scratch Postgres. If set, every dump is restored
#          into it and checked BEFORE anything is uploaded, so an unrestorable dump fails the job and never
#          becomes the "latest backup". (The full encrypted-file drill, with the private key, is the runbook's.)
#
# Output under  backup:<bucket>/db/<UTC timestamp>/ :
#   public.dump.age   schema + data + GRANT/REVOKE state of the `public` schema   (pg_dump custom format, encrypted)
#   auth.dump.age     auth.users + auth.identities (the accounts); sessions are deliberately NOT backed up
#   manifest.json     row counts and SHA-256 of the encrypted files — contains no personal data
# Each run writes a NEW timestamped folder: previous versions are never overwritten (spec §6: multiple versions).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=rclone-env.sh
. "$here/rclone-env.sh"
need DATABASE_URL AGE_RECIPIENT
backup_remote

ts="$(date -u +%Y%m%dT%H%M%SZ)"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
mkdir "$work/out"

# Counts taken BEFORE dumping. audit_logs is append-only and users are never deleted (accounts are anonymised),
# so a faithful backup must contain AT LEAST these many rows — that is what verify-backup-restore.sh asserts.
counts="$(psql "$DATABASE_URL" -Atq -c "select json_build_object(
  'audit_logs', (select count(*) from public.audit_logs),
  'auth_users', (select count(*) from auth.users),
  'public_tables', (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','p')))")"

# ORDER MATTERS: public first, auth second. public rows reference auth.users; a user created between the two
# dumps is then present in auth (harmless extra) instead of missing from it (which would break the foreign keys
# on restore).
# --no-owner: the owner role differs per project. ACLs are KEPT on purpose: they carry migration 0038's REVOKEs.
pg_dump "$DATABASE_URL" --format=custom --no-owner --schema=public --file="$work/public.dump"
pg_dump "$DATABASE_URL" --format=custom --no-owner --table=auth.users --table=auth.identities --file="$work/auth.dump"

# Is each archive readable at all? (The full restore test is verify-backup-restore.sh.)
for f in public auth; do pg_restore --list "$work/$f.dump" > /dev/null; done

printf '{"created_at":"%s","counts":%s}\n' "$ts" "$counts" > "$work/manifest.json"
if [ -n "${SCRATCH_RESTORE_URL:-}" ]; then
  echo "testing the dumps by restoring them into the scratch database ..."
  PLAINTEXT_DIR="$work" RESTORE_DATABASE_URL="$SCRATCH_RESTORE_URL" "$here/../verify-backup-restore.sh"
fi

for f in public auth; do
  age --recipient "$AGE_RECIPIENT" --output "$work/out/$f.dump.age" "$work/$f.dump"
done

pub_sha="$(sha256sum "$work/out/public.dump.age" | cut -d' ' -f1)"
auth_sha="$(sha256sum "$work/out/auth.dump.age" | cut -d' ' -f1)"
printf '{"created_at":"%s","counts":%s,"sha256":{"public.dump.age":"%s","auth.dump.age":"%s"}}\n' \
  "$ts" "$counts" "$pub_sha" "$auth_sha" > "$work/out/manifest.json"

dest="backup:${BACKUP_S3_BUCKET}/db/${ts}"
rclone copy "$work/out" "$dest"
# Re-read what landed and compare to what we sent; a truncated upload fails the job here, not at restore time.
rclone check "$work/out" "$dest"

echo "database backup complete: db/${ts} (public $(stat -c %s "$work/out/public.dump.age") bytes, auth $(stat -c %s "$work/out/auth.dump.age") bytes)"
