# 19 — Visual Reference Index

The practical deliverable: a planned-reference table (per `18A`'s schema) plus ready-to-paste Gemini prompts. Every prompt follows the same structured template so results are consistent across screens — never a loose "make a cool dashboard" request.

## 1. Planned reference table

| ID | Screen | Viewport | Priority | Status |
|---|---|---|---|---|
| `DALOLX-UI-PUBLIC-001` | Landing | Desktop 1440 | 1 | planned |
| `DALOLX-UI-PUBLIC-001-M` | Landing | Mobile 390 | 1 | planned |
| `DALOLX-UI-PUBLIC-002` | Services | Desktop 1440 | 3 | planned |
| `DALOLX-UI-PUBLIC-003` | Portfolio index | Desktop 1440 | 3 | planned |
| `DALOLX-UI-PUBLIC-004` | Case study | Desktop 1440 | 4 | planned |
| `DALOLX-UI-CLIENT-001` | Client dashboard home | Desktop 1440 | 1 | planned |
| `DALOLX-UI-CLIENT-001-M` | Client dashboard home | Mobile 390 | 2 | planned |
| `DALOLX-UI-CLIENT-002` | Project workspace | Desktop 1440 | 2 | planned |
| `DALOLX-UI-CLIENT-002-M` | Project workspace | Mobile 390 | 3 | planned |
| `DALOLX-UI-MSG-001` | Messaging | Desktop 1440 | 1 | planned |
| `DALOLX-UI-MSG-001-M` | Messaging | Mobile 390 | 2 | planned |
| `DALOLX-UI-TEAM-001` | Payment verification | Desktop 1440 | 2 | planned |
| `DALOLX-UI-TEAM-002` | Founder dashboard overview | Desktop 1440 | 2 | planned |
| `DALOLX-UI-OWNER-001` | Admin/security | Desktop 1440 | 4 | planned |

**Priority** is the recommended generation order (1 = generate first — these establish the visual language everything else follows, per the "don't generate 50–100 images before coding" restraint principle). Statuses update as you generate/review; keep this table in sync with `/design/references/` per `18A` §4.

## 2. Reusable prompt template

Every prompt fills these fields, in this order, every time:

```
Screen identity: [exact screen name + DALOLX-UI ID]
Brand identity: Dalolx — Enterprise Engineering direction. Logo is a gold spike/star
  mark with wordmark "DALOLX" and tagline "Built Beyond Limits" (used sparingly,
  header/footer only — not a dominant visual element on this screen).
Viewport: [exact pixel width from the table above]
Layout: [from 16 §4 grid rules + 18's specific layout notes for this screen]
Components: [exact component list from 18's "Components" field for this screen]
Hierarchy: [from 18's "Visual hierarchy" field]
Content: [from 18's "Content hierarchy" field — use realistic but clearly
  placeholder-labeled content, e.g. "Acme Retail Co." not a real client name]
Interaction states shown: [from 18's "Interaction states"/"Success" fields —
  specify which state this particular image freezes, e.g. "milestone in
  milestone_review, Approve/Request Revision/Dispute actions visible"]
Spacing: base unit 4px, comfortable density (24px card padding) for client-facing
  screens / compact density (16px card padding) for team/owner screens — per 16 §3.5
Typography: Inter for Latin UI text, tabular/monospace figures for any currency
  amount shown
Color system: color-background #FAFAF8, color-surface #FFFFFF, color-action
  #211F1B (primary buttons — dark neutral, NOT gold), color-accent #B8863A
  (used only as: [specify exact restrained use — underline, left-border, icon]),
  text #1A1917/#5C5850, success #2E7D4F, warning #B8792E, error #C0392B
Visual style: clean, conservative, restrained — Enterprise Engineering direction.
  No gradients, no glow effects, no dramatic dark theatrical backgrounds. This is
  a trust-first B2B tool, not a luxury or crypto product.
Accessibility requirements: visible focus states if any element is shown focused;
  sufficient contrast on all text (dark text on light surfaces, per the color
  system above — never light gray text on white)
Do not invent: no fabricated client names/logos/testimonials/statistics, no
  features not listed in "Components" above, no admin/owner-only controls unless
  this is specifically an owner-surface screen, no dark-mode unless explicitly
  requested (default all references to light mode; dark mode is a secondary
  mode per 16 §1, not the default visual reference)
```

## 3. Worked examples (fully filled)

### `DALOLX-UI-PUBLIC-001` — Landing, Desktop

```
Screen identity: Dalolx Landing Page — DALOLX-UI-PUBLIC-001
Brand identity: Dalolx — Enterprise Engineering direction. Gold spike/star logo +
  "DALOLX" wordmark in the header only, small, understated.
Viewport: 1440px desktop
Layout: centered editorial container ~1140px, full-bleed hero background section
  only, all content below in the constrained container
Components: Hero (headline + one-line value prop + primary CTA button), service
  icon row (5-7 services: Web Development, AI Integration, Automation, API/Backend,
  Database Design, Cybersecurity, UI/UX), process timeline (4 steps: Request,
  Quote, Build, Deliver), 2-3 portfolio case-study cards, trust section (3 founder
  photos/names, equal visual weight, no hierarchy), final CTA block, footer with
  legal links
Hierarchy: hero headline is the single largest element on the page; everything
  else is clearly secondary
Content: headline communicates "professional software engineering team" — do not
  invent a specific tagline, leave as descriptive placeholder text; portfolio
  cards show placeholder project titles clearly marked as examples
Interaction states shown: default/resting state, primary CTA button in its
  default (non-hover) state
Spacing: base unit 4px, generous section spacing (64-96px between major sections)
  — marketing pages breathe, per the editorial container principle
Typography: Inter, large confident hero heading (~48px desktop), body text 16px
Color system: color-background #FAFAF8, color-action #211F1B for the primary CTA
  button (dark charcoal, NOT gold), color-accent #B8863A used only as a thin
  underline beneath the hero headline and small icon accents — never as a large
  fill
Visual style: clean, conservative, restrained — Enterprise Engineering. No
  gradients, no glow, no dark theatrical background. Warm off-white background,
  not stark white.
Accessibility requirements: hero heading clearly the largest/boldest text on the
  page, sufficient contrast on all body text against the off-white background
Do not invent: no fabricated client logos, no specific numeric stats ("500+
  projects" etc.), no real named client testimonials — founder names may appear
  as they're real (Joey, Adonis, third founder) but styled identically to each
  other with no visual hierarchy
```

### `DALOLX-UI-PUBLIC-001-M` — Landing, Mobile

Same as above, with: `Viewport: 390px mobile`, `Layout: single column, full-width sections, service icons in a 2-column grid instead of a row, process timeline stacked vertically`, and add to Interaction states: `sticky CTA button visible after initial scroll`.

### `DALOLX-UI-CLIENT-001` — Client Dashboard Home, Desktop

```
Screen identity: Dalolx Client Dashboard Home — DALOLX-UI-CLIENT-001
Brand identity: Dalolx wordmark small in the top nav bar only; otherwise minimal
  brand presence — this is a working tool, not a marketing surface
Viewport: 1440px desktop
Layout: left sidebar nav (240px) + top bar + main content area, comfortable
  density (24px card padding)
Components: sidebar (Dashboard/Projects/Messages/Payments/Notifications/Profile),
  top bar with notification bell + avatar, 1-2 pending-action cards at the top
  (e.g. "Milestone 2 is ready for your review"), 2-3 active-project summary
  cards below, compact recent-activity list
Hierarchy: pending-action cards have the strongest visual weight (colored left
  border in warning/success tone), project summary cards secondary, activity
  feed lowest
Content: placeholder project titles (e.g. "Company Website Redesign"), one
  project showing status "In Progress," one showing "Milestone Review"
Interaction states shown: default resting state, one pending-action card shown
  in its warning-toned state (milestone awaiting review)
Spacing: 4px base unit, comfortable density, 24px card padding, 16px gutters
  between cards
Typography: Inter, tabular figures for any dollar/ETB amount visible
Color system: color-background #FAFAF8, color-surface #FFFFFF for cards,
  color-warning #B8792E as the pending-action card's left-border accent,
  color-action #211F1B for any button, color-accent #B8863A used only as a
  small active-state indicator in the sidebar nav (never as a card background)
Visual style: clean, operational, trustworthy — this should look like a
  well-built business tool, not a marketing page and not a luxury product
Accessibility requirements: pending-action cards look clearly interactive
  (not flat/static), visible focus outline implied on the primary action button
Do not invent: no fabricated client company logos, no real payment amounts
  beyond illustrative placeholder figures, no admin-only controls visible
  (this is the client view, not team/owner)
```

## 4. Quick-reference parameters for remaining screens

For screens not fully worked above, plug these deltas into §2's template (all other fields follow the same pattern already demonstrated):

| Screen | Key layout note | Must show | Must not show |
|---|---|---|---|
| Services (`PUBLIC-002`) | Stacked category sections, editorial container | Service cards with visible `available`/`coming_soon` distinction | Every service marked "available" (should show an honest mix) |
| Portfolio index (`PUBLIC-003`) | Card grid, 3-column desktop | 2-3 case-study cards, intentionally not padded to look larger | Fake client logos or invented result statistics |
| Project workspace (`CLIENT-002`) | Sectioned/tabbed single project view | Status badge, milestone timeline, one milestone in an actionable state | Any other client's project data (n/a to a mockup, but keep single-tenant framing) |
| Payment verification (`TEAM-001`) | Queue list (left) + detail panel (main), compact density | Payment proof detail (amount, method, reference, screenshot placeholder), Verify/Reject buttons | A "verified" state shown as already-clicked (show the pre-decision state) |
| Founder dashboard overview (`TEAM-002`) | Stat-card row + queue lists, compact density | Pending requests queue, pending payments queue, revenue stat card | Client-facing branding elements — this is an internal tool |
| Admin/security (`OWNER-001`) | Sectioned sidebar within page, compact density | Roles/permissions table, audit log table with the "access is logged" note visible | Any element implying Adonis/third founder have less access — this screen is Joey-only by navigation absence, not by a visible "restricted" label anywhere else |
| Messaging (`MSG-001`) | Two-pane: conversation list + active thread | Message bubbles (sent/received distinct), composer, one system/event message (e.g. "Milestone approved"), one attachment card | Typing indicators, read receipts, presence dots — none of these exist in MVP (`06_MESSAGING_NOTIFICATION_SPEC.md` §5) |

Mobile (`-M`) variants for each: single-column/single-pane equivalents, bottom nav where applicable, per `17` §7.
