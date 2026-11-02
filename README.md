# Dalolx

Client-facing platform + internal operations system for Dalolx, a 3-founder software engineering agency:
public marketing/portfolio site, client dashboard (request → quote → contract → pay → track → message → feedback/support),
and team/owner dashboard.

**Status:** the platform is complete and verified in a sandbox. Nothing has run against real Supabase, Cloudflare,
R2 or Resend yet. What is left is account setup by the owner: start with
[`docs/runbooks/EXTERNAL_SERVICES_REMAINING.md`](docs/runbooks/EXTERNAL_SERVICES_REMAINING.md), then
[`docs/runbooks/launch-checklist.md`](docs/runbooks/launch-checklist.md).

## Source of truth

**This repository implements a specification, it does not define one.** The spec package (24 documents) lives in
`docs/architecture/` — read `00_MASTER_PLATFORM_SPEC.md` and `00_SYSTEM_INVARIANTS.md` before changing anything. The API
contract (`docs/architecture/03_API_CONTRACTS.md`) is checked against the code by a test, so a new route needs a contract row.
`DALOLX_IMPLEMENTATION_BLUEPRINT.md` is the execution plan derived from the spec; if the two disagree, the spec wins.

## Stack

Next.js App Router → OpenNext → Cloudflare Workers · Supabase (Postgres + Auth + Realtime) · Cloudflare R2 (all object storage) ·
Resend (email) · single production environment, no staging tier.

## Local development

Requires Node 20+, Docker (for the local Supabase) and the Supabase CLI.

```bash
cp .env.example .env.local     # fill in the values (see the file's comments)
npm ci
supabase start                 # local Postgres/Auth/Storage via Docker
supabase db push               # apply supabase/migrations/* (0001–0062)
npm run generate:types         # src/types/database.ts from the local schema
npm run dev
```

Local development is personal and ephemeral — never a shared staging environment, and never a substitute for the CI gate.

## Checks (what CI runs; run them before opening a PR)

| Command | What it checks |
|---|---|
| `npm run lint` · `npm run typecheck` | ESLint, TypeScript |
| `npm test` | all unit/component/route tests (vitest), including the structural guards in `tests/unit/hardening/` |
| `supabase test db` | pgTAP: RLS, invariants, function privileges, every Phase feature (`supabase/tests/*.sql`) |
| `npm run build` then `node scripts/audit-bundle-secrets.mjs` | production build; no server secret in any client-shipped file |
| `npm run test:mutation` | mutation sweep: breaks the code on purpose and requires a test to fail (`scripts/mutation-sweep.mjs`) |
| `npm run test:browser` | real-browser checks against a production build (needs Chromium) |

Rules that are enforced by tests, not just by convention: nothing sensitive is enforced in only one layer (Invariant 0); the
service-role key never appears outside `src/server/**`; every database function that can change data is callable by
`service_role` only; money is never changed by any automatic or support action (Invariant 14).

## Deploying

Merging to `main` runs `.github/workflows/deploy.yml` (links Supabase, applies migrations, builds with OpenNext, deploys the Worker,
smoke-tests `/api/health`). GitHub environment/secret names are listed in `docs/runbooks/launch-checklist.md` §1; daily encrypted
backups and the restore drill are in `docs/runbooks/backup-restore.md`.

## Public-site environment variables (Phase 9/10)

| Variable | Purpose | Default |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | Canonical URL for sitemap / Open Graph / canonical tags | `https://dalolx.com` |
| `NEXT_PUBLIC_CONTACT_EMAIL` | Primary public contact inbox | `dve.lumora@gmail.com` |
| `NEXT_PUBLIC_CONTACT_EMAIL_SECONDARY` | Optional second inbox (appears automatically when set) | *(empty)* |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Cloudflare Turnstile widget key for `/contact` | *(unset = widget hidden)* |
| `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile secret, server-only | *(unset = check skipped)* |

**Launch checklist:** set both Turnstile keys before go-live — until then the contact form relies on its per-IP rate limit and hidden honeypot only. Cloudflare's documented always-pass test keys (`1x00000000000000000000AA` / `1x0000000000000000000000000000000AA`) work for staging.
