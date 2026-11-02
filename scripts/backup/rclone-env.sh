#!/usr/bin/env bash
# Sourced by the backup scripts. Defines rclone remotes purely from environment variables, so no config file
# (and therefore no credentials) is ever written to disk or committed.
#
#   backup:   the independent destination (any S3-compatible store — a second Cloudflare account's R2,
#             Backblaze B2, AWS S3). Credentials are WRITE-ONLY-ish by design: see docs/runbooks/backup-restore.md
#             §2 — they must not be able to delete or overwrite, so a compromised CI cannot erase the backups.
#   r2src:    the PRIMARY R2 bucket, read-only credentials.

need() { for v in "$@"; do [ -n "${!v:-}" ] || { echo "::error::missing required environment variable $v" >&2; exit 2; }; done; }

backup_remote() {
  need BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY
  export RCLONE_CONFIG_BACKUP_TYPE=s3
  export RCLONE_CONFIG_BACKUP_PROVIDER=Other
  export RCLONE_CONFIG_BACKUP_ENDPOINT="$BACKUP_S3_ENDPOINT"
  export RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY_ID"
  export RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_ACCESS_KEY"
  export RCLONE_CONFIG_BACKUP_REGION="${BACKUP_S3_REGION:-auto}"
  # The credentials may be scoped to object read/write only; never try to create/inspect the bucket itself.
  export RCLONE_CONFIG_BACKUP_NO_CHECK_BUCKET=true
}
