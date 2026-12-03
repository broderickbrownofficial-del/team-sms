#!/usr/bin/env bash
# Sleep until the next BACKUP_AT (UTC, default 02:00), then dump every 24h.
set -u

BACKUP_AT="${BACKUP_AT:-02:00}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

while true; do
  now="$(date -u +%s)"
  target="$(date -u -d "today $BACKUP_AT" +%s)"
  if [ "$target" -le "$now" ]; then
    target="$(date -u -d "tomorrow $BACKUP_AT" +%s)"
  fi
  sleep "$((target - now))"
  bash "$SCRIPT_DIR/backup.sh" || echo "backup failed, will retry tomorrow"
done
