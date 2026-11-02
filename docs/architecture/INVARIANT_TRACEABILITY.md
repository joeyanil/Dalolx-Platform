# Invariant → named test (Phase 10 DoD: "every invariant gets one explicit, named test")

pgTAP = `supabase/tests/`, vitest = `tests/unit/`. "Gap" rows are stated honestly.

| # | Invariant | Named tests |
|---|---|---|
| 0 | Defense in depth | pgTAP 23 (no definer fn callable by anon/authenticated/PUBLIC, incl. future fns), 24 (RLS enabled+forced on all tables), 25/28 (route rules mirrored in DB); vitest `server-boundary` |
| 1 | Single owner | pgTAP 01; vitest `privileged-actions` (non-owner transfer → 403 + `security_events`; owner needs step-up) |
| 2 | Founder equality | pgTAP 01; vitest `privileged-actions` (founder cannot suspend founder; admin cannot suspend anyone) |
| 3 | Tenant isolation | pgTAP 02, 24 (21 tables, A cannot see B + positive controls), 11, 17, 19 |
| 4 | Payment verification only via server fn by authorized member | pgTAP 04, 23 (direct call denied), 28 (engineer/client/unknown verifier refused) |
| 5 | Deposit gates IN_PROGRESS | pgTAP 03 ("refused without a verified payment"), 18 |
| 6 | Ownership transfer gating | pgTAP 01, 07 (step-up token); vitest `privileged-actions`, `account-deletion` (step-up) |
| 7 | Messaging access = membership | pgTAP 11, 12, 13. Realtime policies: **not executable without Supabase Realtime (gap)** |
| 8 | Files only via grants | pgTAP 19; vitest `files/authorization` |
| 9 | Financial immutability | pgTAP 05, 08, 28 (accepted scope locked for authenticated **and** service_role) |
| 10 | Contract immutability | pgTAP 05, 08, 25 (only client org can accept) |
| 11 | Audit append-only + minimized | pgTAP 05, 15, 24 (no UPDATE/DELETE policy); vitest `audit-minimization` (31) |
| 12 | Reading audit logs is audited | vitest `dashboards/api-routes` + `pages` (event written; non-founder 403 writes nothing; awaited before response) |
| 13 | No unapproved scope | pgTAP 28 (lock + approved-CR escape + negatives); vitest `quote-scope-lock` |
| 14 | Refunds founder-approved, never automatic | pgTAP 10, 28 (engineer/client refused; dispute creates no refund; `fn_issue_refund` is the only writer) |
| 15 | Idempotent send | pgTAP 11 ("retrying with the same client_message_id…") |
| 16 | Deterministic order | vitest `message-ordering` (id tiebreaker, arrival-order independence, cursor round-trip) |
| 17 | File lifecycle reconciliation | pgTAP 19 |
| 18 | Backup independence | **Not testable here** — Phase 11 restore drill |
| 19 | No secrets in client bundle | `scripts/audit-bundle-secrets.mjs` (CI + pre-deploy); vitest `ci-guards`, `server-boundary` |
| 20 | Schema via migrations only | All 43 migrations apply from empty each run (CI `supabase db push --local`); **drift detection vs production is Phase 11** |

Acceptance spec 12 §2: 2.1–2.3, 2.5, 2.8 covered by existing suites; **2.4** (`privileged-actions`), **2.6** (pgTAP 24), **2.9** (`privileged-actions` + pgTAP 27), **2.10** (pgTAP 26 + `account-deletion`) added in Phase 10; 2.7 (file download grant) by pgTAP 19 + `files/authorization`.
Not verified live: GoTrue, PostgREST, Realtime, R2, Resend, Turnstile.
