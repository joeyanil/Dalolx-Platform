# 13 — Implementation Plan

Dependency-ordered, not a feature checklist. Each phase's "why before next" explains the actual dependency, and each has a definition of done (DoD) verifiable against `12_TESTING_ACCEPTANCE_SPEC.md`.

```
Phase 0: Foundation
   ↓
Phase 1: Database + migrations + RLS
   ↓
Phase 2: Auth + RBAC + owner model
   ↓
Phase 3: Core API (projects, organizations, quotes, contracts)
   ↓
Phase 4: Commercial/payment system
   ↓
Phase 5: File system
   ↓
Phase 6: Messaging/realtime
   ↓
Phase 7: Notifications
   ↓
Phase 8: Dashboards (client, team, owner)
   ↓
Phase 9: Public site
   ↓
Phase 10: Testing/security hardening pass
   ↓
Phase 11: Production deployment
```

### Phase 0 — Foundation
**Work:** repo scaffold (Next.js App Router), Cloudflare Workers + OpenNext deployment wired end-to-end for a trivial "hello world" route, production environment provisioned (`01_SYSTEM_ARCHITECTURE.md` §11), CI pipeline (migration application, linting, test running).
**Why first:** every later phase needs a working deploy pipeline to be tested safely before feature work begins.
**DoD:** a trivial change can deploy directly to production through the real pipeline (code review + CI checks passing), with the production Supabase project/R2 bucket confirmed correctly configured.

### Phase 1 — Database + migrations + RLS
**Work:** implement `02_DATABASE_SPEC.md` in full: tables, enums, constraints, indexes, `system_owners` bootstrap, RLS policies, the core trigger/function set (`fn_transition_project_status`, `fn_verify_payment`, immutability triggers).
**Why before Phase 2:** auth/authorization has nothing to enforce without the schema and RLS policies existing first.
**DoD:** RLS test suite (`12_TESTING_ACCEPTANCE_SPEC.md` §3) passes for every table against representative role queries; immutability triggers verified to reject illegal updates.

### Phase 2 — Auth + RBAC + owner model
**Work:** registration/verification/login/logout/password-reset, `roles`/`permissions` seed data, invitation flow, `system_owners` bootstrap + `fn_grant_owner`, reauthentication step-up flow.
**Why before Phase 3:** every core API endpoint requires a working auth+authz layer to test against meaningfully.
**DoD:** acceptance tests §2.4 and §2.9 in `12_TESTING_ACCEPTANCE_SPEC.md` pass.

### Phase 3 — Core API (projects, organizations, quotes, contracts)
**Work:** organization/client onboarding, project intake + state machine (`05_PROJECT_WORKFLOW_SPEC.md`), quotes/quote_versions, contracts/contract_versions.
**Why before Phase 4:** payments are meaningless without a project + accepted quote + accepted contract to attach them to.
**DoD:** acceptance test §2.2 passes; the full `SUBMITTED → APPROVED` path is exercisable end-to-end via API.

### Phase 4 — Commercial/payment system
**Work:** invoices, payments, payment_proofs, payment_allocations, `fn_verify_payment`, refunds, disputes, change requests, milestones.
**Why before Phase 5:** file uploads (payment screenshots, deliverables) are conceptually payment/milestone-adjacent and easier to build against a working commercial model.
**DoD:** acceptance tests §2.1, §2.3, §2.5 pass; the full `APPROVED → COMPLETED` path is exercisable end-to-end.

### Phase 5 — File system
**Work:** presigned upload/download flow (`07_FILE_STORAGE_SPEC.md`), `file_access` grants, category-based retention, orphan reconciliation job.
**Why before Phase 6:** messaging attachments depend on the file system existing.
**DoD:** acceptance test §2.7 passes; a manual reconciliation run correctly detects an intentionally-induced drift case in a test run.

### Phase 6 — Messaging/realtime
**Work:** conversations, messages (with idempotency key + ordering), private Realtime channel authorization, attachments, edit/soft-delete.
**Why before Phase 7:** several notification event types are message-triggered.
**DoD:** acceptance test §2.8 passes; a manual reconnect test confirms gap-fill behavior.

### Phase 7 — Notifications
**Work:** `notification_events` generation across all domains implemented so far, delivery fan-out (in-app + email abstraction), preferences, priority enforcement.
**Why before Phase 8:** dashboards display notification badges/counts that need real data to build against meaningfully.
**DoD:** a sample of Critical/Important/Normal events from each domain (payment, milestone, dispute, message) correctly fan out to in-app and email.

### Phase 8 — Dashboards (client, team, owner)
**Work:** every page in `09_DASHBOARD_UI_SPEC.md`, with loading/empty/error states, mobile layout, PWA install/offline behavior.
**Why before Phase 9:** the dashboard is the larger, more complex UI surface; building it before the simpler public site keeps the team focused on the platform's actual product.
**DoD:** every page in the spec exists with all three states (loading/empty/error) implemented, verified on phone-width viewport.

### Phase 9 — Public site
**Work:** homepage, service pages, portfolio, legal pages, SEO metadata/sitemap/robots, intake flow.
**DoD:** Lighthouse (or equivalent) SEO/performance/accessibility checks pass against the budgets in `09_DASHBOARD_UI_SPEC.md` §7; `robots.txt`/sitemap verified to exclude all authenticated routes.

### Phase 10 — Testing/security hardening pass
**Work:** full run of `12_TESTING_ACCEPTANCE_SPEC.md`, penetration-style review of the auth/authorization/payment paths specifically, rate-limit verification, secrets audit (confirm nothing leaked to frontend bundles or logs).
**Why before Phase 11:** this is the last checkpoint before real client money and data touch the system.
**DoD:** every Given/When/Then in `12_TESTING_ACCEPTANCE_SPEC.md` §2 passes; no service-role credential found in any client-shipped bundle.

### Phase 11 — Production deployment
**Work:** production environment finalized, backup automation live and verified (`11_AUDIT_BACKUP_RECOVERY_SPEC.md`), legal documents in place (even if placeholder pending final legal review per Master Spec §15/§24), domain finalized or intentionally left flexible.
**DoD:** a real backup-restoration drill succeeds when restored into a separate temporary project (never production itself, since overwriting production to test a restore would be destructive); legal-document versioning/acceptance flow works end-to-end even with placeholder content.
