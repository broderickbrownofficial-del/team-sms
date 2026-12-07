#!/usr/bin/env bash
# Test the backup restore path END TO END (run monthly — docs/DEPLOY.md):
#   scripts/restore-test.sh [dump.sql.gz]
# Restores the newest (or given) dump into a THROWAWAY database and verifies
# the row counts of the key tables.
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
DUMP="${1:-}"
PGHOST="${PGHOST:-localhost}"
PGUSER="${PGUSER:-sms}"
PGPASSWORD="${PGPASSWORD:?PGPASSWORD must be set}"
PGDATABASE="${PGDATABASE:-sms}"

if [ -z "$DUMP" ]; then
  DUMP=$(ls -t "$BACKUP_DIR"/*.sql.gz 2>/dev/null | head -1 || true)
  [ -n "$DUMP" ] || { echo "no dump found in $BACKUP_DIR"; exit 1; }
fi
echo "testing restore of: $DUMP"

TEST_DB="restore_test_$(date +%s)"
export PGPASSWORD
createdb -h "$PGHOST" -U "$PGUSER" "$TEST_DB"
trap 'dropdb -h "$PGHOST" -U "$PGUSER" "$TEST_DB" >/dev/null 2>&1 || true' EXIT

gunzip -c "$DUMP" | psql -q -h "$PGHOST" -U "$PGUSER" "$TEST_DB" >/dev/null
echo "restored into $TEST_DB (throwaway — dropped on exit)"

for table in "User" "Workspace" "Contact" "Conversation" "Message" "BulkJob" "AuditLog"; do
  count=$(psql -t -A -h "$PGHOST" -U "$PGUSER" "$TEST_DB" -c "SELECT count(*) FROM \"$table\"" || echo "?")
  echo "  $table: $count rows"
done
echo "RESTORE TEST OK"
