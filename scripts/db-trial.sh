#!/usr/bin/env bash
# Trial migrations on the hosted database, always rolled back.
#
#   npm run db:trial -- supabase/migrations/<new>.sql   a new migration + every check
#   npm run db:trial                                     every check on the live schema
#
# Builds one file: BEGIN; the given migrations; every supabase/tests/*.checks.sql;
# ROLLBACK. Runs it with the Supabase CLI and deletes it. Each checks file
# raises an error when a check fails, so the command fails on the first one;
# otherwise it prints the last file's result line. Nothing is ever committed.
# One command instead of a chain, so it asks for one permission at most.
set -euo pipefail
cd "$(dirname "$0")/.."

trial="test-results/db-trial.sql"
mkdir -p test-results
trap 'rm -f "$trial"' EXIT

{
  echo "begin;"
  for migration in "$@"; do cat "$migration"; done
  cat supabase/tests/*.checks.sql
  echo "rollback;"
} > "$trial"

npx supabase db query --remote -f "$trial" --yes
