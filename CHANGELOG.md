# CHANGELOG

Everything changed relative to the production code in `dalolx-handoff.zip`. Grouped by feature. Migrations are new (0064, 0065); none of 0001–0063 was touched. No infra files, `middleware.ts`/`proxy.ts`, storage or email adapters were edited.

## 0. Latest pass: alive portals, simpler payment proof
- **Payment proof:** a bank (CBE) or Telebirr payment needs only the screenshot. The transaction ID and date fields are hidden for those two and still required for USDT and Payoneer (`src/validation/payments.ts`, `PaymentSubmitForm`, team payments page shows "Screenshot only"). Unit tests added.
- **Motion layer in the portals:** CountUp, Reveal, Tick, `clay-lift`, `bar-grow`, shimmer, breathe, ping, shake. Only transform and opacity animate; reduced motion is honoured.
- **Fixed:** clients could never approve a milestone in the real flow (status mismatch); the team portfolio "View live" link pointed to `/work/...` (404) instead of `/portfolio/...`; small tap targets on the public header, footer, login and contact chips.
- **Contact form:** quick-start chips, a live character hint, and a success state that lists what happens next.
- **Messages:** bubbles with tails and a rise-in, a friendly empty thread, larger action buttons, easier-to-hit people list.

## 1. Bugs fixed (found by running every page against the real database)
| Bug | Where | Fix |
|---|---|---|
| `/team/team` crashed ("Could not load the team"), `/owner/roles` crashed, assignee pickers on tasks / project assignment / owner settings silently empty, project member names missing | queries embedded `profiles(...)` from `user_roles` / `project_members`, which had no relationship to `profiles` | **migration `0064_profile_embeds.sql`**: second foreign key to `profiles(id)` on both tables, `NOT VALID` (new rows enforced, existing rows not re-checked, cannot fail on live data) |
| `/owner/financial` crashed; `/api/financial/export` failed | refund → `payments(projects(title))` assumed a `payments.project_id` that does not exist | project is reached through `payment_allocations → invoices → projects` (`src/app/(owner)/owner/financial/page.tsx`, `src/app/api/financial/export/route.ts`) |
| Passwords could be sent in the web address | sign-in/sign-up/reset forms submitted as a native GET if used before scripts loaded | forms are `method="post"` and their button stays disabled until the page is interactive (`useHydrated` in `src/components/auth/AuthKit.tsx`) |
| Parts of the home page stayed invisible until scrolled far past | scroll-reveal positions went stale after layout shifts | `src/components/marketing/ScrollTriggerSync.tsx` re-measures when page height changes |
| Phone sideways scroll on `/owner/security`, `/owner/settings`, `/dashboard` | non-wrapping rows / long keys | rows wrap; `min-w-0`/`break-all` |

## 2. Navigation
- **Public:** floating glass top bar, bubble bottom bar on phones (Kilinto reference, Dalolx colours), Home added, Sign in in a slim phone top strip, Work appears only once a client-approved project exists (`src/components/marketing/{PublicHeader,PublicBottomNav,nav}.ts*`, `hasPublicWork()`).
- **Signed-in:** one shared frame for client / team / owner (`src/components/dashboard/shell/*`): sidebar, top bar with "New request" (client), light/dark switch (cookie, no flash, circular reveal), bell, sign-out, phone bubble bar with the five documented tabs + **More** sheet (docs/09 §4). Navigation is plain data with icon *names* (components cannot cross server→client).
- Layouts of the three areas now only check access and hand the page to `DashboardShell`; the legal-acceptance gate renders there.

## 3. Design system
`docs/DESIGN_SYSTEM.md`; tokens + clay utilities in `src/app/globals.css` (`.dash`, `.clay*`); Tailwind `dash-*` colours; foundations restyled (`Button`, `Card`, `Input`, `Dialog`, `EmptyState`, `ErrorState`, `PermissionDenied`, `Skeleton`, `StatusBadge`, `Toast`, `PageHeader`). New shared pieces: `ProgressBar`, `KpiCard`, `SectionHeader`, `ChecklistCard`, `ProjectJourney`, `PipelineBar` (`src/components/dashboard/ui/`), `src/lib/project-status.ts`.

## 4. Pages rebuilt or added
| Page | Change |
|---|---|
| Public: `/services`, `/about`, `/` | at-a-glance status table, grouped list, example-project preview, connected steps with notes, founders with role descriptions |
| Auth (5) | new design with show/hide password, live password checklist, progress buttons, error nudge; verify-email keeps the deploy chat's link-consumption + spam tip |
| `/dashboard` | first-run checklist, four KPIs, "needs your attention" with a button each, project cards with milestone progress, coming up |
| `/dashboard/projects/[id]` | stage journey + progress; milestone amounts use the quote's real currency |
| `/dashboard/payments` | due now / waiting / verified KPIs, invoices to pay, proof form, history |
| `/team` | KPIs linking to queues, pipeline chart, requests and payments waiting, recent projects |
| `/owner` | verified revenue, invoiced-not-paid, payments to verify, projects, clients, disputes, pipeline, latest activity |
| `/` (home) | **Where each service stands**: three cards (Available now lifted in the middle, Company capability, Coming soon) filled from the real catalogue; **FAQ** of seven plain questions as native disclosures, also published as structured data |
| `/about` | each founder card now lists the same number of responsibility tags (the owner's own wording of the two roles); equal weight kept |
| `/dashboard/projects` | Active / Finished / All tabs with counts (defaults to Active, or All when nothing is active), progress bars, plain-word status |
| `/dashboard/projects/new` | three-step guided request (idea → how we work → goal and timing + review), plain-language option cards, draft kept on the device until sent; same API call as before |
| `/dashboard/notifications` | grouped Today / Earlier, unread marker that is not colour-only, **Mark all as read** |
| `/dashboard/projects/[id]/milestones`, `/dashboard/files`, `/dashboard/support`, `/dashboard/settings`, messages list | milestones as a path with real currency and inline actions; files filter + tiles; support form and history side by side; settings jump links; conversation list restyle |
| `/team/requests`, `/team/projects` | waiting time on requests; status counts, client filter and progress bars on projects |
| `/services/[slug]`, `/portfolio`, `/legal/[doc]` | other services; honest hero while no project may be shown; print / save as PDF and links to other documents |
| **NEW** `/owner/services` | add / edit / delete categories and services; changes appear on the public Services page immediately |
| Remaining portal pages | inherit the new frame, theme and foundation components; per-page briefs in `docs/page-briefs/` |

### Redone after the sandbox reset
- **Quick jump** (`/` or Ctrl/⌘K): `shell/QuickJump.tsx` + `quick-jump-search.ts`, button in the top bar; lists the area's pages with everyday words ("invoice" finds Payments), arrow keys, Enter, Esc, focus returns, "You are here".
- **DataTable** (`dashboard/ui/DataTable.tsx`): plain-data props, search, sortable columns (`aria-sort`), filter chips, pages, cards on phones. Used on **/team/contracts** and **/owner/audit-logs** (audit write on every load kept).
- **/team/team** roster: clay list, initials, "(you)", owner marker. `ExportCsvLink` restyled.

### Public site: new palette and GSAP scroll motion (owner request)
- **Palette** (`SITE` in `src/lib/brand.ts`, `.public-site` tokens in `globals.css`): warm paper ground, white cards, near-black "ink" islands (`.pub-ink`: hero, top bar, bottom bar, call to action, footer, sign-in side panel) and ONE accent, ember `#F26B45` (dark `#B5360A` for text and focus rings on paper). Modelled on the owner's reference screens. The public site is now light with ink islands (it was always dark). The logo mark keeps its kit gradient on ink and is drawn solid black on paper, as the kit prescribes. Portals and emails are unchanged.
- **Scroll motion, all GSAP:** page background drifts between four paper tones by section (`ScrollAtmosphere`) with a top progress line; the pinned "How a project runs" stage and the service marquee were moved from framer-motion to GSAP ScrollTrigger / ticker (`source/ScrollSplitCard.tsx`, `source/ScrollBasedVelocity.tsx`); `ScrollTilt` scrubs the dashboard preview upright; slow CSS colour fields (`Aurora`) behind page heroes and the call to action. All off under reduced motion.
- Tests: `scroll-atmosphere.test.ts` (AA contrast on every tone), brand token and contrast tests now check the site palette.

### Pages and global pieces added after the reset
- Team: project detail (journey, progress, jump links, real currency), payments (KPIs + refunds table), reports (KPIs + stage chart), portfolio, messages, clients, support, tasks wording. Owner: financial, roles, security, content, settings. Old colour classes migrated to the portal theme tokens across all portal files.
- Global: per-page **help drawer** (`?` in the top bar, with the status legend), role-based **quick action** ("New task" for team, "Add service" for owner), first-run **checklists** on team and owner overviews.

## 5. New endpoints (documented in `docs/architecture/03_API_CONTRACTS.md`)
`POST /api/owner/services`, `PATCH|DELETE /api/owner/services/:id`, `POST /api/owner/service-categories`, `PATCH|DELETE /api/owner/service-categories/:id` — founder/owner only, audited (`SERVICE_*`), denials recorded as `forbidden_catalogue_edit`, writes run under the caller's RLS.

## 6. Migrations
| File | What | Deploy note |
|---|---|---|
| `00000000000064_profile_embeds.sql` | `NOT VALID` foreign keys from `user_roles.user_id` and `project_members.user_id` to `profiles(id)` | safe on live data; apply before deploying the code |
| `00000000000065_legal_starter_drafts.sql` | version 2 of the ten legal entries as **unpublished starter drafts** with a "STARTER DRAFT — lawyer must review" banner and `[bracketed]` blanks | nothing is published; public legal pages keep "Being finalized" until the owner publishes from `/owner/content` |

## 7. Tests and tooling
- Tests: new `tests/unit/public/navigation.test.tsx`, `tests/unit/auth/auth-kit.test.tsx`, `tests/unit/dashboards/portal-ui.test.tsx`; updated `layouts-and-boundaries`, `ssr-csp-safety`, `ci-guards` (legal gate lives in the shell), `pages` (client home / team overview wording). Real-browser scripts in `tests/browser/`; local sample data in `tests/fixtures/dev-seed.sql` (never for production).
- Env vars: none added. Dependencies: none added.

## 8. Decisions that differ from a source (see MASTER_PLAN §4)
Public site stays always-dark (founder decision) while portals have light + dark; legal starters are unpublished drafts, not live policies; the owner **Roles** screen stays read-only and team members are managed at `/team/team` (invite, suspend, reinstate) rather than a second manager.

## Security upgrade
- Next 16.4.6, React 19.3.1, zod 4.6.7, vitest 5.1.1 (+vite 8), supabase-js, gsap 3.15.1, opennext/wrangler/aws-sdk updated.
- `tar` and `glob` pinned through `overrides` (pulled in by the Supabase CLI and OpenNext). `npm audit`: 0 vulnerabilities.
- Ids are validated with `z.guid()` (zod 4's `uuid()` rejects non-RFC ids the database may hold).
- Checks: tsc clean, eslint 0 errors, 1378/1378 unit tests, production build passes.

## Landing upgrade, new logo and intro
- New logo: a small woven "x" (ink stroke over an ember stroke) with a lowercase wordmark. Regenerated favicon, app icons, OG image and the email logo. Old four-arm logo code, WebGL hero scene, three and animejs removed.
- SaaS-style hero: centred headline, typewriter of real services, and an interactive "Example project" window (Milestones, Messages, Files, Payments) that auto-cycles until touched.
- "What your project page gives you": four plain tiles replace the old preview. No invented numbers or customers.
- Intro (from the supplied package) plays on the landing page only: full on the first visit in a session, short after, skipped for reduced motion or `?dx-intro=off`. Recoloured from cyan/magenta to the ember palette so it matches the new logo. GSAP comes from the site bundle; a CSS timer hides the overlay if the script never starts.
