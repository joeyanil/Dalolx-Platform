#!/usr/bin/env bash
# Migration-drift check (Invariant 20: supabase/migrations is the ONLY way the schema changes; no console DDL).
#
# Builds the schema the migration files SHOULD produce in an empty scratch database, then compares it with the live
# database. Any difference is a change somebody made by hand (or a migration that was never applied). READ-ONLY on
# production: only pg_dump, SELECTs and the read-only restore-checks.sql run against it.
#
#   needs: psql, pg_dump (major >= the server's), diff
#   env:   DATABASE_URL   the live database (a read-only credential is enough)
#          SCRATCH_URL    an EMPTY scratch Postgres; it is written to. Refused if it is not empty or equals DATABASE_URL.
#
# Three checks:
#   1. applied migrations (supabase_migrations.schema_migrations) == the files in supabase/migrations
#   2. the `public` schema's structure == the structure produced by applying those files from scratch
#   3. the security posture holds on the LIVE database (RLS forced everywhere; no PUBLIC/anon/authenticated EXECUTE on
#      definer functions) — checked directly, because privilege defaults legitimately differ between a plain scratch
#      Postgres and a Supabase project, so privileges are NOT part of the structural diff.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
if [ -z "${DATABASE_URL:-}" ] || [ -z "${SCRATCH_URL:-}" ]; then echo "DATABASE_URL and SCRATCH_URL are required" >&2; exit 2; fi
[ "$DATABASE_URL" != "$SCRATCH_URL" ] || { echo "REFUSED: SCRATCH_URL is the live DATABASE_URL" >&2; exit 3; }
existing="$(psql "$SCRATCH_URL" -Atq -c "select count(*) from information_schema.tables where table_schema = 'public'")"
[ "$existing" = "0" ] || { echo "REFUSED: the scratch database already has $existing table(s) in public" >&2; exit 3; }

work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
fail=0

echo "1/3 applied migrations vs files"
find "$root/supabase/migrations" -name '*.sql' -printf '%f\n' | sed -E 's/^([0-9]+)_.*/\1/' | sort > "$work/files.txt"
if psql "$DATABASE_URL" -Atq -c "select 1 from information_schema.tables where table_schema='supabase_migrations' and table_name='schema_migrations'" | grep -q 1; then
  psql "$DATABASE_URL" -Atq -c "select version from supabase_migrations.schema_migrations" | sort > "$work/applied.txt"
  pending="$(comm -23 "$work/files.txt" "$work/applied.txt" | tr '\n' ' ')"
  manual="$(comm -13 "$work/files.txt" "$work/applied.txt" | tr '\n' ' ')"
  if [ -z "$pending" ]; then echo "  ok   every migration file is applied"; else echo "  FAIL not applied to the live database: $pending"; fail=1; fi
  if [ -z "$manual" ]; then echo "  ok   nothing applied that has no file"; else echo "  FAIL applied but with no file in the repo (hand-applied?): $manual"; fail=1; fi
else
  echo "  FAIL the live database has no supabase_migrations.schema_migrations table: migrations are not being applied through the CLI"
  fail=1
fi

echo "2/3 building the expected schema from the files, then diffing the public schema"
psql "$SCRATCH_URL" -v ON_ERROR_STOP=1 -q -f "$root/scripts/local-postgres-only/setup_auth_stub.sql" > /dev/null
for f in "$root"/supabase/migrations/*.sql; do
  psql "$SCRATCH_URL" -v ON_ERROR_STOP=1 -q -f "$f" > /dev/null 2> "$work/mig.err" || { echo "  FAIL migration $(basename "$f") does not apply to an empty database"; cat "$work/mig.err"; exit 1; }
done
dump() { # normalised so that only real structural differences remain
  pg_dump "$1" --schema-only --no-owner --no-privileges --schema=public \
    | grep -v -E '^(--|\\restrict|\\unrestrict|SET |SELECT pg_catalog\.set_config)' | sed -E '/^$/d'
}
dump "$SCRATCH_URL" > "$work/expected.sql"
dump "$DATABASE_URL" > "$work/live.sql"
if diff -u "$work/expected.sql" "$work/live.sql" > "$work/schema.diff"; then
  echo "  ok   the live public schema matches the migrations ($(wc -l < "$work/expected.sql") lines compared)"
else
  echo "  FAIL the live public schema differs from the migrations (--- expected from files, +++ live):"
  head -n 60 "$work/schema.diff"
  fail=1
fi

echo "3/3 security posture of the live database"
while IFS='|' read -r name failures; do
  if [ "$failures" = "0" ]; then echo "  ok   $name"; else echo "  FAIL $name ($failures)"; fail=1; fi
done < <(psql "$DATABASE_URL" -Atq -F'|' -f "$here/backup/restore-checks.sql")

if [ "$fail" = 0 ]; then echo "NO DRIFT"; else echo "DRIFT DETECTED" >&2; exit 1; fi
