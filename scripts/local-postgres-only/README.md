# Local-Postgres-only test scaffolding

These files exist purely because this repository was verified in a sandbox
with no Supabase CLI / Docker available (no network path to provision one).
They are **not** part of the real pgTAP suite in `supabase/tests/` and must
never be placed there — `supabase test db` runs every file in that directory
as a TAP-emitting test, and neither file here conforms to that format.

- `setup_auth_stub.sql` — creates `auth.users`, `auth.uid()`, and the
  `anon`/`authenticated`/`service_role` roles against a **plain, non-Supabase
  Postgres instance**. A real `supabase start` (local, via Docker) already
  provisions all of this natively — this file should never need to run
  against a real Supabase stack, local or hosted. It's defensively written
  with `IF NOT EXISTS` guards so it's harmless if it ever did.
- `superseded_manual_verification.sql` — the original hand-written
  verification script from before this repository had a real pgTAP suite.
  Superseded by `supabase/tests/*.sql`; kept here for history rather than
  deleted outright.

To reproduce local verification without the Supabase CLI (matching how this
repository's own remediation was verified):
```
psql -f scripts/local-postgres-only/setup_auth_stub.sql -d your_db
for f in supabase/migrations/*.sql; do psql -f "$f" -d your_db; done
psql -d your_db -c "create extension if not exists pgtap;"
pg_prove -d your_db supabase/tests/*.sql
```
