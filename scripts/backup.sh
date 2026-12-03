#!/usr/bin/env bash
# Nightly database backup: dump, gzip, prune, optional off-site copy (rclone).
# Runs from the backup container in docker-compose.yml, or from cron on the VPS.
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
: "${PGDATABASE:?PGDATABASE must be set}"

mkdir -p "$BACKUP_DIR"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="$BACKUP_DIR/$PGDATABASE-$TS.sql.gz"
TMP="$OUT.tmp"

pg_dump --no-owner --no-privileges -h "${PGHOST:-postgres}" -U "${PGUSER:-sms}" "$PGDATABASE" | gzip -9 > "$TMP"
mv "$TMP" "$OUT"
echo "backup written: $OUT"

find "$BACKUP_DIR" -name '*.sql.gz' -type f -mtime "+$RETENTION_DAYS" -delete

if [ -n "${RCLONE_REMOTE:-}" ]; then
  rclone copy "$OUT" "$RCLONE_REMOTE"
  echo "backup copied to $RCLONE_REMOTE"
fi
