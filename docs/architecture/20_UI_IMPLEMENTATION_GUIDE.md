# 20 — UI Implementation Guide

How a coding AI (or developer) turns `15`–`19` plus the eventually-approved Gemini references into actual Next.js code. This is the closing document of the design package — read last, after the tokens/UX/screens/references above already exist.

## 1. The authority order when sources conflict

**[CONFIRMED]** If a reference image and a written spec ever disagree, the order of authority is:

```
00_SYSTEM_INVARIANTS.md / 00_MASTER_PLATFORM_SPEC.md  (business/security rules — never overridden by visuals)
        ↓
16_DESIGN_SYSTEM.md  (exact tokens — colors, type, spacing)
        ↓
18_UI_SCREEN_SPEC.md  (exact states, components, behavior)
        ↓
Approved reference image  (visual composition guidance — layout feel, spatial
   relationships, general polish level)
```

A reference image is read for *layout intent and visual polish*, never for *exact pixel values* — those come from `16`'s tokens. If a Gemini image renders a button in a shade of gold, the implementer uses `color-action` (#211F1B) anyway, because §1 of `16` explains *why* that decision was made and a static image can't carry that reasoning. This is the concrete answer to `18A`'s stated purpose: images are references, not the specification.

## 2. Token implementation

- `16`'s color/typography/spacing tokens become Tailwind theme extensions (`tailwind.config` `theme.extend.colors`/`fontFamily`/`spacing`) or CSS custom properties consumed by Tailwind — either approach is acceptable, but **pick one and use it everywhere**, never mix inline hex values and token references in the same codebase.
- Density modes (`16` §3.5) are implemented as a prop/context (`density="comfortable" | "compact"`) on shared components (Card, Table, DataRow), not as two separate component libraries — a Card component takes a density prop and applies the corresponding padding token, so client-facing and team-facing surfaces share the same underlying component.
- Dark mode uses Tailwind's `dark:` variant driven by a class on `<html>`, toggled by user preference (`prefers-color-scheme` as the default, explicit user override stored — per Master Spec's artifact rules, **never** in `localStorage` if it's bundled with other sensitive preference data; a simple theme-only preference is low-risk and may use `localStorage` on its own, distinct from the sensitive-data rule in `16` §7 which concerns project/financial/contract content specifically).

## 3. Component library organization

```
/components
  /foundations   (Button, IconButton, Badge, Avatar, Divider, Tooltip, Spinner, Skeleton)
  /forms         (Input, Textarea, Select, CurrencyInput, FileUpload, ValidationMessage, ...)
  /marketing     (Hero, ServiceCard, PortfolioCard, CaseStudyBlock, Testimonial, CTA, ProcessTimeline)
  /dashboard     (Sidebar, TopNav, Breadcrumb, PageHeader, StatCard, DataTable, ActivityFeed,
                  StatusBadge, MilestoneCard, PaymentCard)
  /messaging     (ConversationList, MessageBubble, Composer, AttachmentCard, SystemMessage,
                  UnreadDivider)
```

Each component implements the full state set from `16` §5 (default→hover→focus→active→disabled→loading→error→empty→mobile) as part of its own definition — not left to whichever screen happens to use it first. **[RECOMMENDATION]** a Storybook-style catalog (or equivalent component-driven-development tool) documents every state for every component in isolation, which is also what makes `12_TESTING_ACCEPTANCE_SPEC.md`'s UI-facing acceptance checks concretely testable.

## 4. Screen implementation

Each screen in `18` maps to a Next.js route per `01_SYSTEM_ARCHITECTURE.md` §3's public/authenticated boundary. Build order follows `13_IMPLEMENTATION_PLAN.md` Phase 8/9 — dashboards before public site. Within a screen: compose from the component library in §3 above, wire to the API contracts in `03_API_CONTRACTS.md`, and implement every state `18` specifies for that screen (loading/empty/error/success/permission-denied/mobile) — a screen isn't "done" until all of those states actually exist in code, not just the happy path.

## 5. Responsive implementation

Tailwind's breakpoint system maps directly to `16` §4's breakpoints (mobile `<640px`/tablet `640–1023px`/desktop `≥1024px`). Build mobile-first (base styles = mobile, `md:`/`lg:` variants layer up), consistent with `09_DASHBOARD_UI_SPEC.md`'s mobile-first requirement — this also naturally produces the desktop+mobile reference-image pairing in `19`, since the same component is what's being validated at both widths.

## 6. Working with approved references

Once a reference image in `/design/references/` reaches `approved` status (`18A` §4):

1. Note it in the relevant screen's implementation PR/commit for traceability (e.g., "implements `DALOLX-UI-CLIENT-001`").
2. Extract layout proportions and spacing *relationships* from the image (e.g., "sidebar-to-content ratio," "card grid rhythm") — cross-check these against `16`/`18`'s stated values rather than eyeballing new numbers from the image alone.
3. If the image reveals something the written spec didn't anticipate (a layout problem only visible once composed), that's a legitimate finding — fix it by updating `16`/`18` first, then the code, so the docs and the implementation never silently diverge. A reference image is never a reason to build something the text spec doesn't also describe.

## 7. When a reference is `superseded`

If `16`/`17`/`18` change materially after a reference was approved (e.g., a future token change), the reference's status moves to `superseded` in `19`'s table rather than being silently left in place looking current. Implementation continues to follow the *written* spec regardless — a stale image is a scheduling/regeneration task, never a reason to implement outdated behavior.

## 8. Testing tie-in

Component-level visual/interaction states map directly to `12_TESTING_ACCEPTANCE_SPEC.md`'s accessibility and mobile/PWA testing categories. **[ROADMAP]** automated visual-regression testing (screenshot diffing against approved references) is a natural extension of this system once the component library stabilizes — not required for MVP, but the ID system in `18A` was deliberately designed so it would slot in cleanly later without renaming anything.
