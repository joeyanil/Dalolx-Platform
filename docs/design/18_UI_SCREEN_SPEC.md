# 18 — UI Screen Specification

The full template applied to Dalolx's 9 anchor screens (the ones that establish the visual/interaction language everything else follows): **Page objective → User intent → Visual hierarchy → Layout → Content hierarchy → Components → Interaction states → Loading → Empty → Error → Success → Permission denied → Mobile → Accessibility → Realtime → Animation → Analytics → Reference ID**. Every other page in `09_DASHBOARD_UI_SPEC.md`'s page list inherits this template's *patterns*; §10 below extends that list with the fields `09` didn't originally cover, without re-deriving every field for every page.

---

## 1. Landing Page (public)

- **Objective:** convert a cold visitor into either a project request or, at minimum, a returning visitor who now understands what Dalolx does.
- **User intent:** "Can this team actually build what I need, and can I trust them with it?"
- **Visual hierarchy:** Hero headline > one-line value prop > service icons > CTA. Nothing competes with the hero for the first viewport.
- **Layout:** Editorial container (`16` §4, `1140px`, pending validation), full-bleed hero background only (not full-bleed content below).
- **Content hierarchy:** per `17` §2 flow (Hero → what we do → services → process → work → trust → CTA → footer).
- **Components:** Hero, Service card ×N, Process timeline, Portfolio card ×N (max 3–4 above the fold of the section, "view all" beyond), CTA block, Footer.
- **Interaction states:** service cards have a hover elevation (`color-surface-raised`); CTA button follows `16` §5.1 Button spec exactly.
- **Loading:** server-rendered — no client-side loading state for first paint (SEO/perf requirement, `10_PUBLIC_SITE_SEO_PORTFOLIO.md` §3).
- **Empty:** if the portfolio section has 0–2 entries, it renders intentionally small (`17` §9) rather than padded with placeholders.
- **Error:** none expected (static/server-rendered content) beyond a generic 500 fallback page.
- **Success:** N/A (informational page) — success is measured by CTA click, not an in-page state.
- **Permission denied:** N/A — fully public.
- **Mobile:** hero copy shortens proportionally, service cards stack 1-column, CTA remains reachable without excessive scroll (sticky CTA **[RECOMMENDATION]** on mobile only, above the fold after initial scroll).
- **Accessibility:** hero heading is a real `<h1>`, one per page; all imagery has alt text describing actual content (no decorative-only alt spam).
- **Realtime:** none.
- **Animation:** restrained per Direction C — fade/slide-in on scroll, respecting `prefers-reduced-motion` (`16` §6).
- **Analytics:** CTA click-through rate, service-card click-through, scroll depth to portfolio section.
- **Reference ID:** `DALOLX-UI-PUBLIC-001` (desktop), `DALOLX-UI-PUBLIC-001-M` (mobile) — see `18A`/`19`.

## 2. Services Page (public)

- **Objective:** let a visitor self-qualify — "yes, this is the kind of work I need" — before submitting a request.
- **User intent:** "What exactly can they do, and is my project type covered?"
- **Visual hierarchy:** category grouping > individual service detail > technology list.
- **Layout:** editorial container, category sections stacked vertically.
- **Content hierarchy:** category name → services within it, each showing name, description, and its `available`/`company_capability`/`coming_soon` state distinctly (Master Spec §2.3 — never blurred, this is a hard content rule, not a style preference).
- **Components:** Service card (expanded variant, showing technology tags), status indicator (visually distinct per state, not just a text label — e.g., `coming_soon` uses a muted treatment, never the same visual weight as `available`).
- **Interaction states:** clicking a service scrolls to/expands detail rather than navigating away, keeping context.
- **Loading:** server-rendered.
- **Empty:** a category with zero currently-available services still displays honestly (e.g., all `coming_soon`), never hidden to look more complete than it is.
- **Error:** generic 500 fallback.
- **Success:** N/A.
- **Permission denied:** N/A.
- **Mobile:** category sections collapse to accordions to manage scroll length.
- **Accessibility:** service status is conveyed by more than color alone (icon + text label), for colorblind users.
- **Realtime:** none.
- **Animation:** accordion expand/collapse, restrained easing.
- **Analytics:** which services get the most engagement (informs future prioritization).
- **Reference ID:** `DALOLX-UI-PUBLIC-002` / `-002-M`.

## 3. Portfolio / Case Study (public)

- **Objective:** provide credible evidence, honestly scaled to what Dalolx actually has.
- **User intent:** "Show me real, finished work like mine."
- **Visual hierarchy:** project title/result > problem/solution narrative > technical detail.
- **Layout:** index page (card grid, `16` §4 card-grid pattern) → individual case-study page (editorial, long-form).
- **Content hierarchy:** per `02_DATABASE_SPEC.md` `portfolio_projects` fields — problem, solution, services, technologies, results, timeline, team contribution.
- **Components:** Portfolio card, Case-study block, Technology tag list, confidentiality indicator (a `confidential`-visibility project simply doesn't appear here at all — there's no "redacted" placeholder card, since that would itself imply more volume than is being shown).
- **Interaction states:** card hover reveals a "read case study" affordance.
- **Loading:** server-rendered.
- **Empty:** intentional small-state per `17` §9 if few entries exist — a single well-presented case study is the honest, correct MVP state, not a failure to fix.
- **Error:** 404 for an invalid/confidential case-study URL, indistinguishable from a truly nonexistent one (doesn't confirm existence of confidential work).
- **Success:** N/A.
- **Permission denied:** N/A (confidential entries are excluded at the query level, never fetched-then-hidden client-side).
- **Mobile:** single-column card grid, case-study body reflows to comfortable reading width.
- **Accessibility:** case-study images have descriptive alt text; heading structure follows a logical h1→h2→h3 hierarchy per case study.
- **Realtime:** none.
- **Animation:** minimal — this content should feel considered, not flashy.
- **Analytics:** case-study read-through rate, correlation with subsequent project requests.
- **Reference ID:** `DALOLX-UI-PUBLIC-003` (index) / `DALOLX-UI-PUBLIC-004` (case study) / mobile variants `-003-M`/`-004-M`.

## 4. Client Dashboard Home

- **Objective:** answer "what needs my attention" within one glance, per `17` §3.
- **User intent:** "Did anything happen with my project since I last checked?"
- **Visual hierarchy:** pending-action cards (top, highest visual weight) > active project summaries > recent activity.
- **Layout:** comfortable density (`16` §3.5), single-column on mobile, card-based on desktop.
- **Content hierarchy:** anything requiring the client's action first (milestone awaiting review, payment rejected) → project status summaries → notifications preview.
- **Components:** Pending-action card (uses `color-warning`/`color-error` accents matching urgency), Project summary card, Activity feed (compact list).
- **Interaction states:** pending-action cards are directly tappable into the relevant detail view — never "go find it yourself in the project list."
- **Loading:** skeleton cards (`09_DASHBOARD_UI_SPEC.md` §2).
- **Empty:** "Nothing needs your attention right now" + a secondary prompt if the client has no projects yet at all ("Submit your first request").
- **Error:** retry banner, non-technical language (`17` §10).
- **Success:** N/A (this is a landing/summary view, not an action page).
- **Permission denied:** N/A (own-data-only by definition — Invariant 3 makes cross-tenant data structurally unreachable here).
- **Mobile:** cards stack full-width, bottom tab nav persistent.
- **Accessibility:** pending-action cards are real links/buttons (keyboard reachable), not div-onClick patterns.
- **Realtime:** pending-action cards update live as project/payment/message state changes (`01_SYSTEM_ARCHITECTURE.md` §6 notification lifecycle → UI).
- **Animation:** new pending-action cards can use a subtle entrance animation (respecting reduced-motion) to draw attention without being jarring.
- **Analytics:** time-to-first-action after a new pending item appears (informs whether the notification/UI loop is actually working).
- **Reference ID:** `DALOLX-UI-CLIENT-001` / `-001-M`.

## 5. Project Workspace (client-facing project detail)

- **Objective:** give the client a complete, self-serve picture of one project's status, without needing to ask "where are we."
- **User intent:** "What's the current state, what do I need to do, and what's already happened?"
- **Visual hierarchy:** current status (top, prominent) > next action if any > milestones > quote/contract/payment summary > linked conversation entry point.
- **Layout:** comfortable density, sectioned single-scroll page on mobile, tabbed or sectioned on desktop (Overview / Milestones / Payments / Files / Messages as sub-sections or tabs — **[RECOMMENDATION, validate in build]** tabs on desktop, accordion/stacked sections on mobile).
- **Content hierarchy:** status badge (using the exact `project_status` enum from `05_PROJECT_WORKFLOW_SPEC.md`, human-readable label, not the raw enum value) → milestone timeline → commercial summary → files → messages entry point.
- **Components:** Status badge, Milestone card (with the client_response sub-state visible), Timeline, Payment card, File list (categorized per `07_FILE_STORAGE_SPEC.md`), "Open conversation" CTA.
- **Interaction states:** milestone cards expand to show delivery notes + the Approve/Request Revision/Dispute actions (`05_PROJECT_WORKFLOW_SPEC.md` §1.4) only when the milestone is actually in `milestone_review` — the actions are simply absent otherwise, not shown-disabled.
- **Loading:** skeleton sections load independently (milestones can render before payment history finishes fetching).
- **Empty:** a project with no milestones yet (still in `quote_sent`/`awaiting_approval`) shows the quote/approval state prominently instead of an empty milestone list.
- **Error:** section-level retry (a failed payment-history fetch doesn't block the rest of the page).
- **Success:** an action (approve milestone, accept quote) shows an immediate confirmation state inline, not just a toast that could be missed.
- **Permission denied:** cross-tenant access attempt (Invariant 3) → non-revealing 404, per `17` §10.
- **Mobile:** sections stack vertically in priority order (status → next action → milestones → rest).
- **Accessibility:** status changes are announced via a live region for screen-reader users watching realtime updates.
- **Realtime:** status/milestone changes update live (project-detail is exactly the kind of page where a client might have it open while the team acts).
- **Animation:** status badge transition (e.g., color shift on status change) is subtle, reduced-motion-safe.
- **Analytics:** time spent on page correlated with support-request volume (a well-designed page should reduce "what's happening with my project" support messages).
- **Reference ID:** `DALOLX-UI-CLIENT-002` / `-002-M`.

## 6. Messaging Workspace

- **Objective:** professional, Telegram-quality collaboration — the platform's signature interaction surface (`06_MESSAGING_NOTIFICATION_SPEC.md` §4).
- **User intent:** "I need to talk to the team/client about this project right now."
- **Visual hierarchy:** conversation list (secondary) + active conversation (primary focus).
- **Layout:** two-pane desktop (list + active conversation), single-pane mobile (list → conversation, back-navigable).
- **Content hierarchy:** unread conversations surfaced first in the list; within a conversation, chronological with date separators (`16` §5.4).
- **Components:** all of `16` §5.4's messaging component list (bubble, composer, attachment card, system message, unread divider, etc.).
- **Interaction states:** composer disabled state while a message is sending (optimistic bubble shown immediately, per `06` §3); attachment upload shows inline progress, not a separate modal.
- **Loading:** skeleton conversation list; message history paginates on scroll-up with a loading indicator at the top of the thread, never a full-page spinner that loses scroll position.
- **Empty:** "No conversations yet" only applies to a client/team member with literally zero project relationships — otherwise a conversation always exists once a project does.
- **Error:** reconnect banner on realtime drop (`06_MESSAGING_NOTIFICATION_SPEC.md` §3), with automatic gap-fill on reconnect — the banner clears itself once resolved, doesn't require a manual dismiss-then-hope.
- **Success:** message send success is implicit (the optimistic bubble simply persists) rather than an explicit toast, which would be noise in a chat context.
- **Permission denied:** a non-member attempting to reach a conversation URL directly → non-revealing 404 (Invariant 7).
- **Mobile:** composer bottom-anchored above the keyboard (`16` §5.4), conversation list is the default view on entry.
- **Accessibility:** new messages announced via a polite live region (not assertive/interrupting); full keyboard send (Enter) with Shift+Enter for newline.
- **Realtime:** the canonical realtime-heavy screen — full behavior per `06_MESSAGING_NOTIFICATION_SPEC.md` §1–3.
- **Animation:** new message entrance is a minimal fade/slide, never a bouncy or attention-grabbing effect that would feel unprofessional in a client-facing tool.
- **Analytics:** message response-time (feeds the internal response-time tracking from Master Spec §9), attachment usage rate.
- **Reference ID:** `DALOLX-UI-MSG-001` / `-001-M`.

## 7. Payment Verification (team-facing)

- **Objective:** let a founder verify real money accurately and safely, fast enough to not bottleneck projects, careful enough to never misclick.
- **User intent:** "Is this payment proof legitimate, and can I safely mark it verified?"
- **Visual hierarchy:** proof evidence (screenshot, reference, amount, method, timestamp) front and center > verify/reject actions secondary but clear.
- **Layout:** compact density (`16` §3.5), queue list (left/top) + detail panel (main).
- **Content hierarchy:** claimed amount and method first (what the client says happened), screenshot second (evidence), then the action row.
- **Components:** Payment queue row, Proof detail panel, two-step confirm dialog (`17` §6 destructive/financial pattern) for both verify and reject.
- **Interaction states:** verify/reject buttons are disabled (not hidden) once a payment leaves `submitted` status while the founder is mid-review, to prevent a race against another founder acting on the same item simultaneously — surfaced with a clear "already handled by [name]" message, not a silent failure.
- **Loading:** skeleton queue rows; proof detail loads independently of the queue list.
- **Empty:** "No pending payments" — a genuinely good state for a founder to see, styled positively, not as a dead-end.
- **Error:** if verification fails server-side (e.g., idempotency guard triggers because it was already verified), the UI shows the actual current state rather than a generic error, since `03_API_CONTRACTS.md` §5 treats this as a safe idempotent case, not a failure.
- **Success:** immediate inline state change (row moves out of the pending queue, detail panel confirms "Verified by [founder] at [time]") — this is exactly the moment Master Spec Invariant 4/12 audit trail becomes user-visible.
- **Permission denied:** a team member without `payments.verify` sees the queue as read-only (view detail, no action buttons) rather than the page being inaccessible — useful for a future PM role that can review but not verify.
- **Mobile:** camera-friendly proof viewing (pinch-zoom on the screenshot), same two-step confirm pattern, no shortcuts taken on financial safety for the sake of a smaller screen.
- **Accessibility:** the two-step confirm dialog traps focus appropriately and is fully keyboard-operable — this is one of the highest-stakes screens in the product and cannot degrade on assistive tech.
- **Realtime:** queue updates live if another founder acts on an item first (ties to the race-condition handling in "Interaction states" above).
- **Animation:** none beyond standard state transitions — this screen prioritizes clarity over polish.
- **Analytics:** time-to-verification (feeds operational metrics), rejection rate by method (data-quality signal on which payment methods produce more disputed proofs).
- **Reference ID:** `DALOLX-UI-TEAM-001`.

## 8. Founder Dashboard (Overview)

- **Objective:** one screen answering "what does the business need from me today."
- **User intent:** "What's pending, what's urgent, what's the state of things."
- **Visual hierarchy:** urgent/blocking items (disputes, rejected payments needing follow-up) > pending queues (requests, payments) > general activity/revenue snapshot.
- **Layout:** compact density, dashboard-grid (stat cards + queue lists).
- **Content hierarchy:** per Master Spec §8.2/§8.3 Overview page contents (active projects, pending requests, pending payments, outstanding milestones, open disputes, recent activity, revenue summary, client growth).
- **Components:** Stat card, Queue list (shared component with §7's payment queue, reused not reinvented), Activity feed.
- **Interaction states:** every queue item is one tap into full detail/action — the overview is a router, not a dead-end summary.
- **Loading:** skeleton stat cards + queue rows, independently resolved.
- **Empty:** a genuinely quiet day (all queues empty) is shown plainly and positively — not padded with filler content to avoid looking "too simple."
- **Error:** per-section retry, since a failed revenue-summary fetch shouldn't block the disputes queue from rendering.
- **Success:** N/A (router page).
- **Permission denied:** N/A (own dashboard).
- **Mobile:** stat cards collapse to a horizontally-scrollable row or stack; queues remain full-width lists.
- **Accessibility:** stat cards use real semantic structure (not just styled divs) so screen-reader users get the actual numbers, not decorative noise.
- **Realtime:** queue counts update live as new requests/payments/disputes arrive.
- **Animation:** minimal — a founder scanning this daily should never feel like they're waiting on decorative motion.
- **Analytics:** internal-only (this page doesn't need external analytics — it *is* an analytics surface for the business).
- **Reference ID:** `DALOLX-UI-TEAM-002`.

## 9. Admin / Security (owner-only)

- **Objective:** give Joey full system-level control without that control ever leaking into any other role's experience (Master Spec §3.1/§3.2.1).
- **User intent:** "I need to change something at the platform level, or review who did what."
- **Visual hierarchy:** clearly separated sub-sections (System settings / Roles & permissions / Audit logs / Security) — this screen is allowed to look different/more serious than the rest of the product, since its audience is exactly one person.
- **Layout:** compact density, sectioned sidebar within the page.
- **Content hierarchy:** per Master Spec §8.3.
- **Components:** Settings form, Role/permission matrix editor, Audit log table (with the persistent "access to this page is logged" note per `09_DASHBOARD_UI_SPEC.md` §3), Security event list.
- **Interaction states:** every mutating action here (role change, security setting change) routes through the reauthentication step-up flow (`04_AUTH_SECURITY_SPEC.md` §6) before it takes effect — the UI should make this step visible and expected, not a surprising extra hurdle.
- **Loading:** skeleton table rows for audit logs (can be a large dataset — paginated, not loaded in full).
- **Empty:** "No security events in this period" is a good, calmly-presented state.
- **Error:** retry banner; a failed reauthentication attempt shows a clear, non-alarming "let's confirm that's you" message rather than a scary security warning for an honest mistake.
- **Success:** explicit confirmation for every completed sensitive action, referencing the resulting audit event so Joey can immediately see the system agrees the action happened.
- **Permission denied:** this entire screen is simply absent from navigation for every non-owner account — there is no "permission denied" state to design because the route itself isn't reachable in the UI for anyone else (backend-enforced regardless, per Invariant 0).
- **Mobile:** functional but not optimized for frequent mobile use — **[RECOMMENDATION]** this is the one screen where a slightly denser, less-polished mobile treatment is acceptable, since it's a rare-access, high-stakes surface rather than a daily-use one.
- **Accessibility:** full keyboard/screen-reader support, same baseline as everywhere else — high-stakes doesn't mean an accessibility exception, if anything the opposite.
- **Realtime:** audit log can live-update for a currently-open view (**[RECOMMENDATION]**, not essential).
- **Animation:** none — this screen should feel serious and stable, not "delightful."
- **Analytics:** N/A (internal-only, single-user surface).
- **Reference ID:** `DALOLX-UI-OWNER-001`.

## 10. Remaining pages — inherited pattern

Every other page already listed in `09_DASHBOARD_UI_SPEC.md` §2/§3 (Projects list, Milestones list, Payments history, Files, Notifications, Profile/Settings, Support, Requests queue, Clients, Contracts, Team, Portfolio management, Reports) follows the same template. Rather than re-deriving all 18 fields per page here, each inherits: the density mode appropriate to its dashboard (`16` §3.5), the loading/empty/error pattern conventions from `17` §10 and this document's anchor examples, the destructive-action confirmation pattern from `17` §6 wherever it performs a sensitive mutation, and a reference ID assigned in `19_VISUAL_REFERENCE_INDEX.md` once that document's numbering is finalized.
