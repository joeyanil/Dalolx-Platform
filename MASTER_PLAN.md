# MASTER_PLAN.md — Dalolx front-end rebuild

One list: everything asked in the design chat **plus** everything in `_handoff/` (HANDOFF_PROMPT, PLAN, WORKFLOW, PAGE_INVENTORY).
Nothing is dropped. Where two sources conflict the stricter requirement wins and the conflict is listed in section 4.
Status values: `done` · `ported` (done earlier on an older copy, re-applied to the production code) · `todo` · `partial` · `blocked` (needs something outside the sandbox).
This file is updated as work proceeds; the final state is in the zip.

## 1. Tasks from the design chat (earlier work, decisions and passing remarks)

| # | Task / decision | Source | Pages | Status |
|---|---|---|---|---|
| C1 | Upgrade the whole site front end: design, UX, flow, micro-interactions, motion (GSAP), "anything not mentioned", deeply; backend untouched unless it breaks the front | chat, first message | all | in progress |
| C2 | Use every uploaded skill pack as knowledge (frontend-design, impeccable, taste, ui-ux-pro-max, secure-coding, superpowers, remotion, agent-skills, etc.); "every skill guides with depth, don't ignore them" | chat | all | partial (frontend-design, impeccable craft-floor, taste, humanizer read and applied; remaining packs consulted per phase) |
| C3 | Humanizer pass on all copy: written like a person, not generic or AI-sounding | chat | all public + auth copy | partial (public/auth done; portal copy per page) |
| C4 | Talk to the owner in plain language; ask decisions in plain written text (never the tap-option tool) | chat | process | ongoing |
| C5 | Founders: exactly two, JA (CTO) and AG (COO), equal visual weight on About, concise professional descriptions (not fake biographies), photos optional, no invented photos or personal details | chat decision 1 | /about | ported |
| C6 | Small heading labels: keep, but only where they add value (not above every heading) | chat decision 2 | all | partial (About, Services done; audit the rest) |
| C7 | Legal pages: keep the "Being finalized" notices; do not invent legal text that looks authoritative | chat decision 3 | /legal, /legal/[doc], /register | see conflict K1 |
| C8 | Contact-form spam protection (Cloudflare Turnstile): leave disabled until real production keys exist; make it configurable; **no fake keys** | chat decision 4 | /contact | todo (verify wiring, document env) |
| C9 | Keep the improved copy as long as meaning, facts and the copy brief hold | chat decision 5 | public | ongoing |
| C10 | Public site first: review and improve every public page; refine animation without hurting performance; improve responsive (especially mobile); inspect in a real browser, not only builds/tests; test every important interaction and form; preserve functionality and architecture | chat "next steps" | public | in progress |
| C11 | Follow the existing design docs (`docs/design/*`) as source of truth; do not casually override intentional decisions (3D hero, pinned "How a project runs", always-dark public site) | chat | public | ongoing |
| C12 | Keep the project buildable; run typecheck/lint/tests after each phase | chat | all | ongoing |
| C13 | Template adaptation (Lustro + Celadon): take the product card, the comparison table, the floating-notes idea and the lifted three-card layout, **adapted** to Dalolx content (no fake stats, logos, testimonials, prices — copy-brief rules) | chat | / , /services | partial: product card ("See where your project stands") ported, comparison table ("Services at a glance") ported, floating notes ported (phone / static steps). **Not done:** three-card lifted layout; services-status chips row on Home |
| C14 | Keep the 3D hero and the pinned desktop "How a project runs"; floating-notes idea only in the steps | chat | / | ported |
| C15 | Drop tool-bubbles row and stats strip (copy-brief forbids invented numbers/tools); make the site stronger instead of just removing | chat | / | ported |
| C16 | Navigation from the Kilinto HTML: floating glass top bar on desktop; floating bubble bottom bar on phones; Home as a tab; Login in a slim top strip on phones; no light/dark switch on the public site (founder decision: always dark) | chat | public shell | ported |
| C17 | "Work" appears in navigation only once a client-approved project exists; pages stay separate only if they can fill their place alone | chat | public nav, footer | ported |
| C18 | Design sign up, login, forgot password (and verify, invite) with motion and micro-interactions: show/hide password, live password checklist, progress buttons, error nudge, reduced-motion respected | chat | auth (5 pages) | ported — must be merged with the deploy chat's verify-email / reset-password fixes |
| C19 | Real-browser tests for nav and auth (tests/browser/*) | chat | public, auth | ported |
| C20 | Bug found while testing: scroll-reveals stayed invisible after layout shifts (stale ScrollTrigger positions) → `ScrollTriggerSync` | chat | public | ported |
| C21 | Signed-in rebuild beyond restyling: every portal page gets what the whole system needs (graphs, buttons, placement, flows), not only paint | chat (latest) | client/team/owner | **partial**: shell for all 37 portal pages; rebuilt in depth: client home, projects list, new-request wizard, project header, payments, notifications, team overview, owner overview, owner Services manager. Not yet rebuilt page-by-page: see section 6 |
| C22 | Claymorphism: use the supplied KSS clay library (recipe: fill + drop shadow + dark inset + light inset, spring press, circular theme switch, bubble nav, swipe toast, empty-state, toggles…) in Dalolx colours (cyan accent), light + dark | chat | portals, auth | partial (clay tokens + shell built on old copy; re-port to production code) |
| C23 | Design references supplied as images (foundations sheet, UI/UX design-system brief, app flow) → build a complete design system (layers, elevation levels, radius/border tokens, icon rules, controls, tabs, breadcrumbs, stepper, pagination, data display, feedback) and the sign-up → verify → onboarding → home flow | chat (latest) | all | todo → `docs/DESIGN_SYSTEM.md` |
| C24 | Deliver once, at the end, for the entire platform (no per-page zips) | chat | process | ongoing |
| C25 | User reported: after sign-up + verified email the dashboard was empty/white/broken | chat | client dashboard | fixed upstream by deploy chat (icons-as-props crash, payments query); re-verify in browser |
| C26 | Services page redesign (at-a-glance table + calm grouped detail list), status legend by shape not colour | chat | /services | ported |
| C27 | Home "See where your project stands" example-project preview (labelled example, real dashboard wording) | chat | / | ported |
| C28 | About: editorial principles list, founders with role descriptions | chat | /about | ported |
| C29 | Sample-data and signed-in review stubs for browser review | chat | tooling | superseded by the real harness (`_handoff/test-harness`) |

## 2. Tasks from the handoff (`HANDOFF_PROMPT.md`, `PLAN.md`, `WORKFLOW.md`)

| # | Task | Pages | Status |
|---|---|---|---|
| H1 | Start from the production zip; never undo deploy-chat fixes (B2 storage, Next 16, Brevo, migration 0063, icon crash, payments query, verify/reset redirects, workflows) | — | in force |
| H2 | Hard rules: do not edit infra files, migrations 0001–0063, `middleware.ts`, storage/email adapters; no function props server→client; verify every query against the real schema; no secrets; Node ≥ 20; typecheck + lint (0 errors) + vitest green; keep brand + light/dark; no invented facts | — | in force |
| H3 | Phase 0 foundation: shared components (KPI card, chart card, data table with sort/filter/search/pagination + mobile card view, timeline, empty state, status badge, file tile, progress bar, breadcrumbs, avatar stack), loading/empty/error states, navigation, role redirects, 404/500 | all | todo |
| H4 | Global pieces: global search / quick jump (`/`), "+ New" quick action, notification bell + page, per-page help drawer, welcome checklist per role, status legend, toasts, confirm dialogs, skeletons, error boundary with retry, custom 404/500, signed-out return-to-page, footer | portals | todo |
| H5 | Phase 1 public + auth: Home (promise, services, how it works, featured work, proof, FAQ, CTA, sticky mobile CTA), Services (filter, includes, timeline, quote), Service detail, Portfolio (filters), Portfolio detail, About, Contact (confirmation state), Legal index/doc (TOC, date, print) | 9 public + 5 auth | partial |
| H6 | Register: strength meter, legal checkboxes, why-we-ask; Verify: spam tip, resend with cooldown, change email; Sign in: remembers destination; Reset: 4 steps with cooldown; Invite: who/what/role, expired/used handling | 5 auth | partial |
| H7 | Phase 2 client portal: Home (welcome checklist, KPIs, needs-attention, active projects with progress, activity, upcoming milestones), Projects list, New project wizard (4 steps + draft), Project detail (tabs: overview, quote, contract, milestones, payments, files, messages), Milestones, Messages (list/thread), Files, Payments (+ proof upload), Notifications, Settings, Support | 12 | todo |
| H8 | Phase 3 team portal: Home, Requests, Projects (kanban + table), Project detail, Tasks (board + list), Clients, Contracts, Payments verification queue, Messages, Reports (charts, CSV), Portfolio manager (+ editor), Team directory, Support, Notifications, Settings | 17 | todo |
| H9 | Phase 4 owner portal: Overview (KPIs, charts, alerts), Financial, Roles, Security, Audit logs, Content, Settings | 7 | todo |
| H10 | NEW screens: Owner → Services & categories manager; Owner → Team members manager; starter content (editable, no fabricated portfolio/testimonials) | owner + public | todo |
| H11 | Legal: real starter documents + publish flow in `/owner/content` + register acceptance appears once published | /legal, /register, /owner/content | todo (see K1) |
| H12 | Home complete and credible with zero projects/testimonials, filling in automatically | / | partial |
| H13 | Client first-run: welcome checklist after first sign-in (profile, first project, review quote, pay) | /dashboard | todo |
| H14 | CSP: find every `style=""` causing console errors; move to classes or nonce-safe approach; console clean | all | todo |
| H15 | Hero: visible first paint, not blank until intro finishes; reduced motion respected | / | todo |
| H16 | Test every page × role × 3 sizes × light/dark with the real harness; console errors, failed requests, overflow, dead links, wrong redirects; per-page pass/fail + screenshots | all 51 | todo |
| H17 | Per-page briefs in `docs/page-briefs/<route>.md`; `docs/DESIGN_SYSTEM.md`; `PROGRESS.md` appended after every page | all | todo |
| H18 | Nine journeys (visitor→client, start project, quote→contract→delivery, payments, communication, team workflow, owner oversight, account recovery, invitation) run end to end | — | todo |
| H19 | Deliverables: one zip (no node_modules/.next/.git/.env*/`_handoff`), `CHANGELOG.md` (files by feature, new migrations 064+, env vars, dependencies, any hard-rule contact), `TEST_REPORT.md` (+ `test-report/` screenshots) | — | todo |
| H20 | Realtime messaging and B2 uploads cannot be tested locally: keep code paths intact, test around them, list as known gaps | messages, files | blocked (documented) |

## 3. Page matrix (all 51)

Order: Phase 0 → public + auth → client → team → owner → journeys. Briefs live in `docs/page-briefs/`. Status is updated in `PROGRESS.md` and the test table in `TEST_REPORT.md`.

| Area | Count | Routes |
|---|---|---|
| public | 9 | `/` `/about` `/contact` `/legal` `/legal/[doc]` `/portfolio` `/portfolio/[slug]` `/services` `/services/[slug]` |
| auth | 5 | `/login` `/register` `/reset-password` `/verify-email` `/invite/[token]` |
| client | 12 | `/dashboard` `/dashboard/projects` `/dashboard/projects/new` `/dashboard/projects/[id]` `/dashboard/projects/[id]/milestones` `/dashboard/messages` `/dashboard/messages/[conversationId]` `/dashboard/files` `/dashboard/payments` `/dashboard/notifications` `/dashboard/settings` `/dashboard/support` |
| team | 18 | `/team` `/team/requests` `/team/projects` `/team/projects/[id]` `/team/tasks` `/team/clients` `/team/contracts` `/team/payments` `/team/messages` `/team/messages/[conversationId]` `/team/reports` `/team/portfolio` `/team/portfolio/new` `/team/portfolio/[id]` `/team/team` `/team/support` `/team/notifications` `/team/settings` |
| owner | 7 | `/owner` `/owner/financial` `/owner/roles` `/owner/security` `/owner/audit-logs` `/owner/content` `/owner/settings` |
| **new** | 2+ | Owner → Services & categories, Owner → Team members (routes chosen in the briefs) |

## 4. Conflicts between the two sources (flagged, not silently resolved)

| # | Conflict | Resolution (stricter wins) |
|---|---|---|
| K1 | Chat decision: "keep Being finalized; do not invent legal documents or placeholder policies that look authoritative" **vs** handoff: "provide proper starter documents + publish flow". | Starter documents are provided **only as clearly labelled drafts** ("Starter draft — have a lawyer review before publishing") that stay **unpublished**; the "Being finalized" notice remains on every public legal page until the owner publishes. Register shows the acceptance box only once published. No document is published by default. |
| K2 | Chat: public site is **always dark** (founder decision, design docs) **vs** handoff rule 7 / PLAN: "keep light/dark support". | Public site stays dark. Light + dark applies to the signed-in portals (and auth screens follow the site). |
| K3 | Chat: don't change the pinned/3D hero **vs** handoff finding 4 (hero heavy, blank until intro ends). | Keep the hero; fix first paint (visible content immediately, intro layers on top), keep reduced-motion path. |
| K4 | Chat: restrained "Direction C" public style **vs** PLAN "modern patterns, charts, cards". | Public stays restrained; richer patterns (charts, boards, tables) live in the portals. |

## 5. Definition of done (from both sources)

Every page has a purpose, real content or a guided empty state, and a next step; every journey completes without a dead end; no console errors, no broken links, no sideways scroll on a phone; each role sees only its own area; typecheck, lint (0 errors) and all tests green; `CHANGELOG.md` and `TEST_REPORT.md` with screenshots delivered in one zip.

## 6. Status at hand-over (honest list of what is still open)

Done: C1 (public + auth + shell), C5–C12, C14–C20, C22–C28, H1–H3 (shared components partly), H5, H6, H7 (home, projects list, wizard, payments, notifications, project header), H8 (overview), H9 (overview), H10 (Services manager), H11 (starter drafts, unpublished), H16 (51 pages × phone/desktop × dark/light), H17 (briefs + design system + progress), H19.

Still open (not started or only partly done):
- **Portal depth:** data tables with sort / filter / search / pagination, tabs on the project page, kanban for team projects, richer team Reports charts, owner Financial charts, messages inbox filters, files grid with previews, support request history.
- **Global pieces (H4):** quick-jump search (`/`), "+ New" quick action, per-page help drawer, team/owner first-run checklists, status legend.
- **H15:** hero first-paint (kept as built; intro still runs before text is fully visible).
- **C8:** Turnstile wiring was read, not re-tested (stays off by design).
- **C13:** the lifted three-card layout and the services-status chips row on the home page.
- **H10:** a separate team-members manager (team roster is at `/team/team`).
- **H18:** journeys 2, 3, 5 and 9 are covered by page states and data, not by every click (needs real uploads, realtime and email).

## 7. Hand-over addendum (latest)
Page-by-page pass completed on: Home (service-state cards + FAQ), About (responsibility tags), Service detail (other services), Portfolio (honest hero while empty), Legal document (print + other documents), client Project page (section links), client Milestones (rebuilt), Messages list, Files (rebuilt), Support, Settings (jump links), team Requests, team Projects list. **Lost in a sandbox reset and still to redo:** quick jump, DataTable (team Contracts, owner Audit log), team roster restyle. Everything still marked *Framed* in `_handoff/HANDOFF.md` section 4 is the remaining work. New owner decisions since the plan: work one page at a time; fast code-first loop; no narration until a stretch is done.
