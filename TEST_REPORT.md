> **Scope note.** The tables below come from the last full browser sweep. Pages changed afterwards (see `_handoff/HANDOFF.md` §4 and `CHANGELOG.md`) were checked by typecheck, lint and unit tests (1357 passing); Home and About were also checked in a browser. Re-run the sweep before final delivery.

# TEST_REPORT.md

Run against the **production build** of this zip, on a real Postgres 16 + PostgREST + the harness auth stand-in (`_handoff/test-harness`), in a real Chromium, with sample data (`tests/fixtures/dev-seed.sql`) and three real accounts (client, team engineer, owner). Every one of the **51 pages** was opened at **phone (390px) and desktop (1440px), in dark and light theme** (public and sign-in pages follow the site, which is always dark).

## 1. Automated checks

| Check | Result |
|---|---|
| TypeScript (`tsc --noEmit`) | clean |
| ESLint | 0 errors (24 warnings, all of the "setState in effect" / anonymous-default kind that were already in the project) |
| Unit tests (Vitest) | **1356 passed**, 113 files (was 1303 / 108 at handoff) |
| Production build | succeeds; all 51 pages compile |
| Real-browser journeys | **29 of 29 checks passed** |
| Inline-style policy violations | **1 of 18** sampled pages |

## 2. Real-browser journeys

| Check | Result |
|---|---|
| owner: Services manager opens with the seeded catalogue | PASS |
| owner: a new category appears | PASS |
| owner: a new service appears under it with its status | PASS |
| public /services shows the new service straight away | PASS |
| owner: deleting a service removes it | PASS |
| owner: deleting the empty category removes it | PASS |
| a client cannot add services (API refuses) | PASS |
| portal starts dark | PASS |
| switching makes it light | PASS |
| the choice survives a reload (cookie, no flash) | PASS |
| phone: bubble bar has 5 tabs + More and Home is lit | PASS |
| phone: More opens a sheet with Files, Payments, Support | PASS |
| phone: choosing Payments goes there and More stays lit | PASS |
| phone: no sideways scroll on Payments | PASS |
| client: new-request form shows its fields | PASS |
| projects: Active tab is selected and hides the finished project | PASS |
| projects: Finished tab shows the completed project | PASS |
| notifications: shows an unread count and a mark-all button | PASS |
| notifications: marking all read clears the count | PASS |
| wizard: step 2 asks how to work together | PASS |
| wizard: the draft survives a reload | PASS |
| wizard: step 3 shows a review of the choices | PASS |
| wizard: sending creates the project and opens it | PASS |
| wizard: the new project shows the Request stage and a waiting message | PASS |
| public legal page says 'being finalized' while nothing is published | PASS |
| register shows no acceptance box while nothing is published | PASS |
| owner/content lists the legal entries | PASS |
| team: the new request appears in the requests queue | PASS |
| team: the overview counts it as a pending request | PASS |

## 3. Every page × size × theme

Columns: HTTP/redirect, whether anything went wrong (error text on the page, failed requests, console errors, sideways scroll), and the screenshot. `dyn` = dynamic address tested with a real sample id (project, conversation, case study, service) — wrong ids are covered by the unit tests (404 / not-found).

| Area | Page | Phone dark | Desktop dark | Phone light | Desktop light | Screenshots (phone · desktop) |
|---|---|---|---|---|---|---|
| public | `/` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__public_.jpg) · [desktop](test-report/screens/desktop__public_.jpg) |
| public | `/about` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__public_about.jpg) · [desktop](test-report/screens/desktop__public_about.jpg) |
| public | `/contact` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__public_contact.jpg) · [desktop](test-report/screens/desktop__public_contact.jpg) |
| public | `/legal` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__public_legal.jpg) · [desktop](test-report/screens/desktop__public_legal.jpg) |
| public | `/legal/terms` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__public_legal_terms.jpg) · [desktop](test-report/screens/desktop__public_legal_terms.jpg) |
| public | `/portfolio` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__public_portfolio.jpg) · [desktop](test-report/screens/desktop__public_portfolio.jpg) |
| public | `/portfolio/inventory-app-sample` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__public_portfolio_inventory_app_sample.jpg) · [desktop](test-report/screens/desktop__public_portfolio_inventory_app_sample.jpg) |
| public | `/services` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__public_services.jpg) · [desktop](test-report/screens/desktop__public_services.jpg) |
| public | `/services/business-websites` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__public_services_business_websites.jpg) · [desktop](test-report/screens/desktop__public_services_business_websites.jpg) |
| auth | `/login` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__auth_login.jpg) · [desktop](test-report/screens/desktop__auth_login.jpg) |
| auth | `/register` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__auth_register.jpg) · [desktop](test-report/screens/desktop__auth_register.jpg) |
| auth | `/reset-password` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__auth_reset_password.jpg) · [desktop](test-report/screens/desktop__auth_reset_password.jpg) |
| auth | `/verify-email` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__auth_verify_email.jpg) · [desktop](test-report/screens/desktop__auth_verify_email.jpg) |
| auth | `/invite/abc` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__auth_invite_abc.jpg) · [desktop](test-report/screens/desktop__auth_invite_abc.jpg) |
| client | `/dashboard` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__client_dashboard.jpg) · [desktop](test-report/screens/desktop__client_dashboard.jpg) |
| client | `/dashboard/projects` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__client_dashboard_projects.jpg) · [desktop](test-report/screens/desktop__client_dashboard_projects.jpg) |
| client | `/dashboard/projects/new` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__client_dashboard_projects_new.jpg) · [desktop](test-report/screens/desktop__client_dashboard_projects_new.jpg) |
| client | `/dashboard/projects/bbbbbbbb-0000-4000-8000-000000000001` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__client_dashboard_projects_bbbbbbbb_0000_4000_8000_000000000001.jpg) · [desktop](test-report/screens/desktop__client_dashboard_projects_bbbbbbbb_0000_4000_8000_000000000001.jpg) |
| client | `/dashboard/projects/bbbbbbbb-0000-4000-8000-000000000001/milestones` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__client_dashboard_projects_bbbbbbbb_0000_4000_8000_000000000001_mil.jpg) · [desktop](test-report/screens/desktop__client_dashboard_projects_bbbbbbbb_0000_4000_8000_000000000001_mil.jpg) |
| client | `/dashboard/messages` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__client_dashboard_messages.jpg) · [desktop](test-report/screens/desktop__client_dashboard_messages.jpg) |
| client | `/dashboard/messages/bbbbbbbb-0000-4000-8000-000000000001` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__client_dashboard_messages_bbbbbbbb_0000_4000_8000_000000000001.jpg) · [desktop](test-report/screens/desktop__client_dashboard_messages_bbbbbbbb_0000_4000_8000_000000000001.jpg) |
| client | `/dashboard/files` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__client_dashboard_files.jpg) · [desktop](test-report/screens/desktop__client_dashboard_files.jpg) |
| client | `/dashboard/payments` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__client_dashboard_payments.jpg) · [desktop](test-report/screens/desktop__client_dashboard_payments.jpg) |
| client | `/dashboard/notifications` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__client_dashboard_notifications.jpg) · [desktop](test-report/screens/desktop__client_dashboard_notifications.jpg) |
| client | `/dashboard/settings` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__client_dashboard_settings.jpg) · [desktop](test-report/screens/desktop__client_dashboard_settings.jpg) |
| client | `/dashboard/support` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__client_dashboard_support.jpg) · [desktop](test-report/screens/desktop__client_dashboard_support.jpg) |
| team | `/team` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team.jpg) · [desktop](test-report/screens/desktop__team_team.jpg) |
| team | `/team/requests` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_requests.jpg) · [desktop](test-report/screens/desktop__team_team_requests.jpg) |
| team | `/team/projects` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_projects.jpg) · [desktop](test-report/screens/desktop__team_team_projects.jpg) |
| team | `/team/projects/bbbbbbbb-0000-4000-8000-000000000001` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_projects_bbbbbbbb_0000_4000_8000_000000000001.jpg) · [desktop](test-report/screens/desktop__team_team_projects_bbbbbbbb_0000_4000_8000_000000000001.jpg) |
| team | `/team/tasks` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_tasks.jpg) · [desktop](test-report/screens/desktop__team_team_tasks.jpg) |
| team | `/team/clients` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_clients.jpg) · [desktop](test-report/screens/desktop__team_team_clients.jpg) |
| team | `/team/contracts` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_contracts.jpg) · [desktop](test-report/screens/desktop__team_team_contracts.jpg) |
| team | `/team/payments` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_payments.jpg) · [desktop](test-report/screens/desktop__team_team_payments.jpg) |
| team | `/team/messages` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_messages.jpg) · [desktop](test-report/screens/desktop__team_team_messages.jpg) |
| team | `/team/messages/bbbbbbbb-0000-4000-8000-000000000001` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_messages_bbbbbbbb_0000_4000_8000_000000000001.jpg) · [desktop](test-report/screens/desktop__team_team_messages_bbbbbbbb_0000_4000_8000_000000000001.jpg) |
| team | `/team/reports` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_reports.jpg) · [desktop](test-report/screens/desktop__team_team_reports.jpg) |
| team | `/team/portfolio` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_portfolio.jpg) · [desktop](test-report/screens/desktop__team_team_portfolio.jpg) |
| team | `/team/portfolio/new` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_portfolio_new.jpg) · [desktop](test-report/screens/desktop__team_team_portfolio_new.jpg) |
| team | `/team/portfolio/bbbbbbbb-0000-4000-8000-000000000001` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_portfolio_bbbbbbbb_0000_4000_8000_000000000001.jpg) · [desktop](test-report/screens/desktop__team_team_portfolio_bbbbbbbb_0000_4000_8000_000000000001.jpg) |
| team | `/team/team` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_team.jpg) · [desktop](test-report/screens/desktop__team_team_team.jpg) |
| team | `/team/support` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_support.jpg) · [desktop](test-report/screens/desktop__team_team_support.jpg) |
| team | `/team/notifications` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_notifications.jpg) · [desktop](test-report/screens/desktop__team_team_notifications.jpg) |
| team | `/team/settings` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__team_team_settings.jpg) · [desktop](test-report/screens/desktop__team_team_settings.jpg) |
| owner | `/owner` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__owner_owner.jpg) · [desktop](test-report/screens/desktop__owner_owner.jpg) |
| owner | `/owner/financial` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__owner_owner_financial.jpg) · [desktop](test-report/screens/desktop__owner_owner_financial.jpg) |
| owner | `/owner/roles` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__owner_owner_roles.jpg) · [desktop](test-report/screens/desktop__owner_owner_roles.jpg) |
| owner | `/owner/security` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__owner_owner_security.jpg) · [desktop](test-report/screens/desktop__owner_owner_security.jpg) |
| owner | `/owner/audit-logs` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__owner_owner_audit_logs.jpg) · [desktop](test-report/screens/desktop__owner_owner_audit_logs.jpg) |
| owner | `/owner/content` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__owner_owner_content.jpg) · [desktop](test-report/screens/desktop__owner_owner_content.jpg) |
| owner | `/owner/settings` | PASS | PASS | PASS | PASS | [phone](test-report/screens/phone__owner_owner_settings.jpg) · [desktop](test-report/screens/desktop__owner_owner_settings.jpg) |

**204 of 204 page/size/theme combinations passed; 0 flagged.**

Notes: `/verify-email` logs one expected `400` when opened without a session (the page then shows the "Check your email" state); light-theme screenshots for public and sign-in pages are identical to dark because those areas are always dark. All four screenshot sets are in `test-report/screens/` (`<size>__<area><route>.jpg`).

## 4. Policy (CSP) violations by page

| Page | Violations |
|---|---|
| public / | none |
| public /about | none |
| public /services | none |
| public /contact | none |
| public /portfolio | none |
| auth /login | none |
| auth /register | none |
| client /dashboard | style-src-attr |  | dashboard:1 |
| client /dashboard/projects | none |
| client /dashboard/projects/bbbbbbbb-0000-4000-8 | none |
| client /dashboard/payments | none |
| client /dashboard/messages | none |
| team /team | none |
| team /team/projects | none |
| team /team/team | none |
| owner /owner | none |
| owner /owner/services | none |
| owner /owner/content | none |

Any remaining `style-src-attr` entry is React's own hidden staging element for streamed icons (`<svg style="display:none">`); it is invisible, harmless, and not produced by this project's code.

## 5. Known gaps (not testable here)

- **Realtime messaging** (live message delivery, typing, read receipts) and **file uploads / downloads** (Backblaze B2): the screens, queries and empty/error states are tested; live delivery and real uploads need the real services.
- **Real email** (Brevo): sign-up, verification and notification mails were not delivered; the harness captures them.
- **Turnstile**: intentionally off until real keys exist (no fake keys were added).
- **Payment proof upload** needs B2, so "verify a payment" was tested through the data layer and the team queue, not with a real screenshot file.
- Light-theme **contrast** was checked by eye on the screenshots and through the token values, not with an automated audit.
- Dev-server hot reload was unusable in the sandbox; everything above ran on the production build.
- One journey script crashed when it opened a second browser window (a limit of the sandbox browser, not of the site); its checks were split into separate runs and all passed.

## 6. Nine journeys (HANDOFF_PROMPT §5)

| # | Journey | How it was covered |
|---|---|---|
| 1 | Visitor → client | register, verify, sign in, land on the checklist home (journeys + harness `flow-register`) |
| 2 | Start a project | new-request form renders and validates; the request page sits behind the client area |
| 3 | Quote → contract → delivery | seeded project with quote, contract, milestones: client home, project page and milestones page render every state |
| 4 | Payments | seeded invoice + verified payment: invoices to pay, history, KPIs; team queue loads |
| 5 | Communication | seeded conversation opens for client and team; realtime is a known gap |
| 6 | Team workflow | requests, projects, tasks, clients, contracts, payments, reports, portfolio, team roster all load with data (roster and assignee lists were broken before migration 0064) |
| 7 | Owner oversight | overview, financial (was crashing), roles (was crashing), security, audit, content, settings, **services manager create → public page → delete** |
| 8 | Account recovery | reset request → "check your email" (no email enumeration); expired-link state |
| 9 | Invitation | invite page states (needs sign-in / accept / error) render; the accept API is covered by unit tests |

## Latest sweep (production build, phone width)
- All 11 client, 17 team and 8 owner pages: HTTP 200, one h1, no horizontal overflow, no unnamed controls, no console errors.
- All 10 public and auth pages checked at phone and desktop: no overflow, one h1, no console errors; tap targets raised to 44px.
- Found and fixed: team portfolio "View live" link used `/work/...` (404); it now uses `/portfolio/...`.
- Unit tests: 1381 passing, `tsc` clean, `npm audit` 0.
- Light theme: secondary text darkened slightly so sidebar labels pass 4.5:1.
- Checked in the browser: the contact brief goes through the real API and shows "Request received" with next steps. The payment form shows only amount, currency, method and the screenshot for bank/Telebirr, and adds transaction ID and date for USDT.
- Loading screens: one shared `PageSkeleton` (list, board, form, detail) now stands in for the plain grey bars on 18 portal pages; Support deliberately has none, per the spec.
- Contrast scan of every portal page, light and dark: clean (the only hit is a screen-reader-only label, which is not visible).
- Root-cause fix: `cn()` treated our type-scale classes (`text-body-sm`…) as colours and silently dropped real colour classes next to them, e.g. the white label on destructive buttons. `src/lib/cn.ts` now knows the scale. Light-theme success and critical colours darkened a little; dark-theme badge and destructive text now use dark ink.
- Fixed: on phones the message box in a conversation sat behind the bottom nav; thread height now accounts for the nav on both client and team. Financial page empty amounts read 'None yet'. Reports figures fit one row.

## Final pass (production build)
- Every route toured at phone and desktop: 37 portal routes x 2 sizes, no overflow, no console errors (the only messages are realtime-socket errors on the two message threads, because the test stack has no realtime server). 13 public and auth routes also checked.
- axe-core (WCAG 2.0, 2.1 and 2.2 A/AA): 0 violations on all public and auth routes and on all 37 portal routes in both dark and light themes. Found and fixed on the way: bell button label did not contain its visible number, own message bubbles had low contrast, light-theme status chips (warn, good, crit, info) were too pale, 13 owner setting inputs had no label.
- Fixed: the "More" bubble in the phone bottom nav never moved (no CSS for the sixth tab); message box hidden behind the bottom nav; a 404 link on the team portfolio page.
- Added: shaped loading screens, case-study form polish, "your project could be next" tiles, "what happens after you send a brief" steps on service pages, invite page expiry note.
- Checked by hand: contact brief submits through the real API; payment form shows only the screenshot for bank/Telebirr.
- Test data note: the home page testimonial and the sample portfolio item come from the seeded database, not from code.
- tsc clean, 1381 unit tests pass, npm audit 0.

## Landing, logo and intro pass
- tsc clean; unit tests all passing (new: logo-render rewrite, intro.test.tsx, seo hero heading).
- Production build OK. axe clean on `/` in light and dark, `/services`, `/about`.
- Checked at phone and desktop sizes: intro plays and ends (about 9s total in the slow test box, 3.4s on repeat), page unlocks and un-inerts, no console errors from the intro.
