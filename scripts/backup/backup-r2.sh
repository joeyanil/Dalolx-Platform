#!/usr/bin/env bash
# Encrypted copy of the CRITICAL R2 categories to the independent destination (11 §5: R2 critical categories only).
#
# Critical = contract_legal, payment_evidence, final_deliverable (spec 11 §5) PLUS milestone_deliverable (owner decision,
# Phase 11: work-in-progress handed to clients must stay recoverable) PLUS portfolio_public (owner decision, Phase 13: the
# case-study images are published content). NOT message_attachment.
# Object keys are "<category>/<random>" (src/server/files/presign.ts), so a category is a key prefix.
#
#   env: B2_ENDPOINT B2_BUCKET_NAME B2_READ_KEY_ID B2_READ_APPLICATION_KEY  (READ-ONLY B2 application key)
#        BACKUP_S3_* (rclone-env.sh)
#        BACKUP_CRYPT_PASSWORD, BACKUP_CRYPT_SALT  (rclone "crypt": encrypts file CONTENT and NAMES at the destination)
#
# `rclone copy`, never `sync`: an object deleted or corrupted in the primary bucket must NOT be propagated into
# the backup. Genuinely-deleted files are only ever aged out at the destination (lifecycle rule, runbook §2).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=rclone-env.sh
. "$here/rclone-env.sh"
need B2_ENDPOINT B2_BUCKET_NAME B2_READ_KEY_ID B2_READ_APPLICATION_KEY BACKUP_CRYPT_PASSWORD BACKUP_CRYPT_SALT
backup_remote

export RCLONE_CONFIG_R2SRC_TYPE=s3
export RCLONE_CONFIG_R2SRC_PROVIDER=Other
export RCLONE_CONFIG_R2SRC_ENDPOINT="$B2_ENDPOINT"
export RCLONE_CONFIG_R2SRC_ACCESS_KEY_ID="$B2_READ_KEY_ID"
export RCLONE_CONFIG_R2SRC_SECRET_ACCESS_KEY="$B2_READ_APPLICATION_KEY"
export RCLONE_CONFIG_R2SRC_NO_CHECK_BUCKET=true

export RCLONE_CONFIG_R2CRYPT_TYPE=crypt
export RCLONE_CONFIG_R2CRYPT_REMOTE="backup:${BACKUP_S3_BUCKET}/r2"
# Assigned separately from `export` so a failing `rclone obscure` stops the script (set -e) instead of being masked.
obscured_password="$(rclone obscure "$BACKUP_CRYPT_PASSWORD")"
obscured_salt="$(rclone obscure "$BACKUP_CRYPT_SALT")"
export RCLONE_CONFIG_R2CRYPT_PASSWORD="$obscured_password"
export RCLONE_CONFIG_R2CRYPT_PASSWORD2="$obscured_salt"

for category in contract_legal payment_evidence milestone_deliverable final_deliverable portfolio_public; do
  echo "copying ${category}/ ..."
  rclone copy "r2src:${B2_BUCKET_NAME}/${category}" "r2crypt:${category}" --transfers 8 --checkers 16 --stats-one-line
done
echo "R2 critical-category backup complete"
