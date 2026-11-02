#!/usr/bin/env bash
# Restoration drill (Phase 11 DoD; 11_AUDIT_BACKUP_RECOVERY_SPEC.md §6/§8): fetch a backup, decrypt it, restore it
# into a SEPARATE EMPTY database, and prove it is a faithful and still-secure copy.
#
#   needs: psql, pg_restore, age, rclone, sha256sum, jq
#   env:   RESTORE_DATABASE_URL   connection string of the SCRATCH target (never production)
#          AGE_IDENTITY_FILE      path to the age PRIVATE key (held offline; CI never has it)
#          BACKUP_S3_*            as rclone-env.sh      -- unless LOCAL_BACKUP_DIR is set
#          BACKUP_PATH            optional, e.g. db/20261004T020000Z (default: the newest)
#          LOCAL_BACKUP_DIR       optional: use an already-downloaded folder instead of the remote
#          PLAINTEXT_DIR          optional: a folder holding UNENCRYPTED public.dump, auth.dump and manifest.json.
#                                 Used by backup-db.sh to test every dump in CI before upload (CI never holds the
#                                 private key, so it cannot decrypt). Skips the download/checksum/decrypt steps.
#          DATABASE_URL           optional: if set, the target must differ from it
#          RESTORE_TARGET         "scratch" (default: plain Postgres, prepared by scratch-prepare.sql)
#                                 or "supabase" (a fresh Supabase project: auth schema already exists -> auth data-only)
#
# SAFETY: this script only ever WRITES to RESTORE_DATABASE_URL, and refuses unless that database has NO tables in
# `public` and is not DATABASE_URL. It cannot be pointed at a live system by accident (blueprint: "never overwrite
# production to test a restore").
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=backup/rclone-env.sh
. "$here/backup/rclone-env.sh"
need RESTORE_DATABASE_URL
[ -n "${PLAINTEXT_DIR:-}" ] || need AGE_IDENTITY_FILE
target="${RESTORE_TARGET:-scratch}"
[ "$target" = scratch ] || [ "$target" = supabase ] || { echo "RESTORE_TARGET must be scratch or supabase" >&2; exit 2; }

if [ -n "${DATABASE_URL:-}" ] && [ "$DATABASE_URL" = "$RESTORE_DATABASE_URL" ]; then
  echo "REFUSED: RESTORE_DATABASE_URL is the production DATABASE_URL" >&2; exit 3
fi
existing="$(psql "$RESTORE_DATABASE_URL" -Atq -c "select count(*) from information_schema.tables where table_schema = 'public'")"
if [ "$existing" != "0" ]; then
  echo "REFUSED: the restore target already has $existing table(s) in public. Use a brand-new, empty database." >&2; exit 3
fi

work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
if [ -n "${PLAINTEXT_DIR:-}" ]; then
  cp "$PLAINTEXT_DIR/public.dump" "$PLAINTEXT_DIR/auth.dump" "$PLAINTEXT_DIR/manifest.json" "$work/"
  echo "1-2/5 plaintext dumps supplied; integrity and decryption steps not applicable"
else
  if [ -n "${LOCAL_BACKUP_DIR:-}" ]; then
    cp "$LOCAL_BACKUP_DIR"/* "$work/"
  else
    backup_remote
    path="${BACKUP_PATH:-}"
    if [ -z "$path" ]; then
      latest="$(rclone lsf --dirs-only "backup:${BACKUP_S3_BUCKET}/db" | sort | tail -n 1)"
      [ -n "$latest" ] || { echo "no backups found under db/" >&2; exit 4; }
      path="db/${latest%/}"
    fi
    echo "restoring from $path"
    rclone copy "backup:${BACKUP_S3_BUCKET}/${path}" "$work"
  fi

  echo "1/5 verifying file integrity against the manifest"
  for f in public.dump.age auth.dump.age; do
    want="$(jq -r --arg f "$f" '.sha256[$f]' "$work/manifest.json")"
    got="$(sha256sum "$work/$f" | cut -d' ' -f1)"
    [ "$want" = "$got" ] || { echo "CHECKSUM MISMATCH on $f" >&2; exit 5; }
  done

  echo "2/5 decrypting"
  for f in public auth; do age --decrypt --identity "$AGE_IDENTITY_FILE" --output "$work/$f.dump" "$work/$f.dump.age"; done
fi

echo "3/5 restoring (auth first, so the public foreign keys have real users to point at)"
if [ "$target" = scratch ]; then
  psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$here/backup/scratch-prepare.sql"
  pg_restore --exit-on-error --no-owner --dbname="$RESTORE_DATABASE_URL" "$work/auth.dump"
else
  # A fresh Supabase project already has the auth tables. Load rows only. `--disable-triggers` needs a SUPERUSER, which
  # Supabase's `postgres` role is not; Supabase's own migration guidance uses session_replication_role=replica instead,
  # passed here through PGOPTIONS so it applies to the restore connection.
  PGOPTIONS="-c session_replication_role=replica" pg_restore --exit-on-error --no-owner --data-only --dbname="$RESTORE_DATABASE_URL" "$work/auth.dump"
fi
# The archive would CREATE SCHEMA public; every fresh Postgres / Supabase project already has one. Drop just that entry.
pg_restore --list "$work/public.dump" | grep -v -E '^[0-9]+; [0-9]+ [0-9]+ SCHEMA - public ' > "$work/public.list"
pg_restore --exit-on-error --no-owner --use-list="$work/public.list" --dbname="$RESTORE_DATABASE_URL" "$work/public.dump"

echo "4/5 data checks against the manifest"
fail=0
check_ge() { # name actual expected
  if [ "$2" -ge "$3" ]; then echo "  ok   $1: $2 (>= $3)"; else echo "  FAIL $1: restored $2 < backed up $3"; fail=1; fi
}
q() { psql "$RESTORE_DATABASE_URL" -Atq -c "$1"; }
check_ge audit_logs   "$(q 'select count(*) from public.audit_logs')" "$(jq -r .counts.audit_logs "$work/manifest.json")"
check_ge auth_users   "$(q 'select count(*) from auth.users')"       "$(jq -r .counts.auth_users "$work/manifest.json")"
tables="$(q "select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','p')")"
want_tables="$(jq -r .counts.public_tables "$work/manifest.json")"
if [ "$tables" = "$want_tables" ]; then echo "  ok   public tables: $tables"; else echo "  FAIL public tables: restored $tables, backed up $want_tables"; fail=1; fi

echo "5/5 security posture of the restored database"
while IFS='|' read -r name failures; do
  if [ "$failures" = "0" ]; then echo "  ok   $name"; else echo "  FAIL $name ($failures)"; fail=1; fi
done < <(psql "$RESTORE_DATABASE_URL" -Atq -F'|' -f "$here/backup/restore-checks.sql")

if [ "$fail" = 0 ]; then echo "RESTORE DRILL PASSED"; else echo "RESTORE DRILL FAILED" >&2; exit 1; fi
