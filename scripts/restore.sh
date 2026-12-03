#!/usr/bin/env bash
# Restore a dump: scripts/restore.sh backups/sms-20261203T020000Z.sql.gz
set -euo pipefail

FILE="${1:?usage: restore.sh <dump.sql.gz>}"
: "${PGDATABASE:?PGDATABASE must be set}"

gunzip -c "$FILE" | psql -h "${PGHOST:-localhost}" -U "${PGUSER:-sms}" "$PGDATABASE"
echo "restore complete"
