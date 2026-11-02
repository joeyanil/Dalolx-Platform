# 16 — Design System (v1.1)

Expands `15_DESIGN_STRATEGY.md` into concrete tokens. Governed by Direction C (Enterprise Engineering) per `15` §2.

## v1.1 changelog (correction pass)

- §1 Color system rewritten: gold is no longer the primary interactive/action color (its light-mode button pairing failed WCAG AA — verified below). Primary action now uses a dark neutral ("ink"); gold becomes a true brand accent, used only where its contrast is independently verified.
- §2 Typography finalized — no more "or equivalent." Latin + Ethiopic (Amharic/Ge'ez) script support is now an explicit, resolved requirement, not an afterthought.
- §4 Layout numbers reclassified as **[RECOMMENDATION — pending validation]**, not settled facts, until checked against real content in `18_UI_SCREEN_SPEC.md`.
- New §3.5: comfortable vs. compact density modes (client-facing vs. internal/admin).
- §5 messaging components expanded from a name-list into an actual sub-spec.
- §6 accessibility expanded from "check contrast" into a full requirements checklist, WCAG 2.2 AA as the explicit baseline (not AAA).
- New §7: sensitive data must never be persisted in browser local storage — closes a gap before `09_DASHBOARD_UI_SPEC.md`'s PWA section gets built out further.
- New §8: payment UX note — MVP is external payment + manual proof, never implied in-platform payment, cross-referencing `08_PAYMENT_COMMERCIAL_SPEC.md`.

## 1. Color system — corrected

**[CONFIRMED]** Brand identity (gold) and interaction color (action) are now separate systems. This directly resolves two problems at once: the accessibility failure below, and `15`'s concern about gold carrying too much semantic weight and tipping the product toward "luxury brand" instead of "engineering-grade."

### 1.1 Why gold was removed as the primary action fill

Independently recomputed (WCAG relative-luminance formula) for white text/background pairings:

| Value | Role tested | Contrast vs. white | AA normal text (4.5:1)? |
|---|---|---|---|
| `#B8863A` | proposed primary button (default) | **3.23:1** | ❌ Fails |
| `#A5762E` | proposed primary button (hover) | **4.01:1** | ❌ Fails |
| `#8F6526` | proposed primary button (active) | **5.18:1** | ✅ Passes |

Only the *active* state passed. A button that's only accessible while being pressed is not accessible. Gold is demoted from "primary action fill" to "accent" as a result — not a stylistic preference, a contrast-driven correction.

### 1.2 Revised palette

| Token | Light value | Dark value | Usage | Verified contrast |
|---|---|---|---|---|
| `color-action` | `#211F1B` | `#D4A356` (gold, deliberately — see below) | Primary button fill | Light: `#211F1B` bg + white text ≈ **17.9:1** ✅ · Dark: `#D4A356` bg + `#1A1917` text ≈ **7.68:1** ✅ (passes AAA too) |
| `color-action-hover` | `#35322C` | `#E0B36A` | Hover state | Both lighten from their base in the direction of more contrast headroom, not less |
| `color-action-active` | `#100F0D` | `#C99640` | Pressed state | — |
| `color-accent` (decorative — icons, underlines, selected-indicator bars, subtle fills) | `#B8863A` | `#D4A356` | Brand presence: nav active-indicator, card left-border on selected state, icon accents | Not text-bearing, so the 4.5:1 text threshold doesn't apply (WCAG 1.4.11 non-text threshold is 3:1, which `#B8863A` clears against white) |
| `color-accent-text` (gold used as text/links) | `#8F6526` | `#D4A356` | Links, "view details" style low-emphasis actions | Light: **5.18:1** ✅ vs white · Dark: **8.24:1** ✅ vs `#121110` |
| `color-background` | `#FAFAF8` | `#121110` | Page background | — |
| `color-surface` / `-raised` / `-elevated` | `#FFFFFF` (+ shadow tiers) | `#1B1A18` / `#232220` / `#2B2A27` | Cards, modals, popovers | — |
| `color-text-primary` | `#1A1917` | `#F3F1EC` | Body/heading text | — |
| `color-text-secondary` | `#5C5850` | `#B8B4AA` | Supporting text | — |
| `color-text-tertiary` | `#8A8578` | `#8A8578` | Metadata, timestamps | — |
| `color-text-disabled` | `#B5B0A5` | `#5C5850` | Disabled labels | — |
| `color-border-subtle` / `-strong` | `#E8E5DD` / `#D4D0C4` | `#33322E` / `#4A4844` | Dividers, input borders | — |
| `color-success` | `#2E7D4F` | `#4CAF77` | Verified payment, approved milestone | — |
| `color-warning` | `#B8792E` | `#D4954A` | On-hold, pending review | — |
| `color-error` | `#C0392B` | `#E05B4C` | Rejected payment, dispute, destructive actions | — |
| `color-info` | `#3B6FA0` | `#6B9BCC` | Neutral informational states | — |

**Dark mode note:** in dark mode, `color-action` deliberately uses gold rather than a light neutral — this is exactly the moment `15`'s "dark mode is where the original brand identity gets to fully exist within the product" plays out, and its contrast (7.68:1) is verified rather than assumed.

**Hard rule (unchanged):** destructive actions (`refund`/`reject`/`cancel`/`delete`) always use `color-error`, never `color-action` or `color-accent`, regardless of how "warm" any of these colors read visually.

**Honesty note:** the table above verifies the specific pairs that were flagged as broken or newly introduced. A full token-by-token contrast audit (every text/background combination in the final component library) remains a required pre-launch checklist item — see §6 — not something this document claims to have exhaustively verified in isolation.

## 2. Typography — finalized

**[CONFIRMED]** No more "or equivalent." Dalolx serves Ethiopian clients directly, so Amharic/Ge'ez script support is a first-class requirement, not a later patch.

| Token | Typeface | Script coverage | License | Notes |
|---|---|---|---|---|
| Latin UI (Display/H1–H4/Body/Body-small/Caption/Label/Overline) | **Inter** | Latin, Greek, Cyrillic | SIL Open Font License (free, no blocker) | Variable font — smooth weight axis, good performance |
| Amharic/Ge'ez script | **Noto Sans Ethiopic** | Ethiopic/Ge'ez block (not covered by Inter at all) | SIL Open Font License (free, no blocker) | **[RECOMMENDATION — verify at implementation time]** whether the current release ships as a variable font or static weights only; either is usable, but pin the exact behavior before build |
| Code/technical | **JetBrains Mono** | Latin (sufficient — code content is Latin by definition) | SIL Open Font License | — |

**Font stack (CSS):** `font-family: 'Inter', 'Noto Sans Ethiopic', system-ui, sans-serif;` — Latin characters render in Inter, Amharic characters automatically fall through to Noto Sans Ethiopic in the same sentence/UI element without a manual language switch. Noto is specifically designed so its Latin and non-Latin members share visual weight/proportions, which is why it's the correct pairing choice rather than an arbitrary second font.

**Scale (unchanged from v1.0, still current):** Display `48→32px` · H1 `36→28` · H2 `28→22` · H3 `22→18` · H4 `18→16` · Body `16→15` · Body-small `14` · Caption `13` · Label `14`. Heading line-height 1.2, body/caption 1.55. **[RECOMMENDATION]** Ethiopic script may need a slightly taller line-height than Latin at the same size (denser glyph shapes) — verify visually once real Amharic content is in the build, don't assume Latin line-height numbers transfer unchanged.

## 3. Spacing system

Base unit 4px: `space-1: 4px` through `space-12: 96px` (unchanged scale from v1.0). **[RECOMMENDATION — pending validation]** — see §4.

### 3.5 Density modes — new

**[CONFIRMED — added in v1.1]** Two explicit density modes, not one spacing scale used everywhere:

| Mode | Applies to | Card padding | Row height (tables) | Font-size baseline |
|---|---|---|---|---|
| **Comfortable** | Client-facing surfaces: dashboard home, projects, milestones, payments, messages | `space-6` (24px) | Generous, single-line-plus-metadata | Standard Body (16px) |
| **Compact** | Internal/admin surfaces: founder/owner queues, tables, reports, audit logs | `space-4` (16px) | Dense, optimized for scanning many rows | Body-small (14px) |

Rationale: a client reviewing one project should never feel like they're looking at an operations console; a founder triaging twenty pending payments needs density, not breathing room. Same token system, different application — not a second design system.

## 4. Grid & layout — reclassified

**[RECOMMENDATION — pending validation against `18_UI_SCREEN_SPEC.md`]** These are sensible starting defaults, not settled facts:

- Marketing container: `1140px` max-width, centered.
- Dashboard container: fluid up to `1440px`.
- Breakpoints: mobile `<640px` · tablet `640–1023px` · desktop `≥1024px`.
- Sidebar: `240px` fixed desktop, drawer below `1024px`.
- Modal: `480px` standard / `720px` content-heavy.
- Card grid: 3-col desktop → 2-col tablet → 1-col mobile.

**Validation requirement:** when `18` lays out real content (a milestone card's actual field count, a message bubble's realistic width, a data table's realistic column count), these numbers get checked against that content — not treated as fixed before the content that has to fit inside them exists.

## 5. Component states

Pattern unchanged: **default → hover → focus → active → disabled → loading → error → empty → mobile**, applied per component. Button/Badge examples from v1.0 carry over with the color update (Button fill is now `color-action`, not `color-primary`/gold).

### 5.4 Messaging components — expanded

**[CONFIRMED — added in v1.1, full detail deferred to `18`'s messaging screen spec]** Messaging is a signature product experience, not a generic comment box, so its component list is specified at the same depth as everything else, not just named:

- **Conversation list:** fixed width on desktop (part of §4 validation), last-message preview truncated to one line, unread state = bold sender/preview text + a `color-accent` dot indicator (not `color-action`, so it doesn't compete visually with real action buttons).
- **Sender identity:** avatar + name, styled identically for every founder per Master Spec §3.1 founder-equality (no visual authority difference) — client sees "Dalolx Team" framing where appropriate, individual founder identity where a specific person is clearly the actor.
- **Message bubble:** sender vs. received visually distinct (alignment + `color-surface` vs `color-action`-tinted background — a light tint, not a full fill, to keep long conversations readable), edited indicator (small "edited" label, not hidden), soft-deleted message shows a neutral placeholder ("Message removed") rather than disappearing without a trace, per `06_MESSAGING_NOTIFICATION_SPEC.md` retention rules.
- **Timestamps & date separators:** relative timestamps ("2h ago") on recent messages, absolute on hover/tap; date-separator rows ("Today," "Aug 21") break up long histories.
- **System/event messages:** milestone and payment events (delivered, approved, payment verified) render as distinct inline system messages within the conversation — visually lighter-weight than a real chat bubble (centered, `color-text-tertiary`, small icon) so they read as *log entries*, not as something either party "said."
- **Attachments:** distinct card types per file category — image files show a thumbnail preview, documents show a file-type icon + filename + size, all respecting the download-authorization flow in `07_FILE_STORAGE_SPEC.md` (no direct link, always through the presigned-URL request).
- **Composer:** auto-growing text field, attachment button, send button disabled while empty, optimistic send with a pending indicator reconciled against the server-confirmed message (`06_MESSAGING_NOTIFICATION_SPEC.md` §3).
- **Content handling:** URLs auto-link (with a visible destination, never disguised), code snippets render in `Code` typography (monospace) if fenced, long messages wrap rather than truncate (truncation is only for list previews, never the message itself), copy-message-text action available on hover/long-press.
- **Mobile:** composer bottom-anchored above the OS keyboard (never obscured by it), attachment picker uses the native file/camera chooser.

## 6. Accessibility — expanded requirements

**[CONFIRMED — corrected in v1.1]** Baseline target is **WCAG 2.2 AA**, not AAA — AAA is not treated as a practical universal requirement, though nothing here prevents exceeding AA where it's easy to do so. Required, not optional:

- **Contrast:** every text/background and meaningful-icon/background pairing meets AA (4.5:1 normal text, 3:1 large text/UI components) — full pairing audit is a pre-launch checklist item, not assumed from the primary tokens alone.
- **Keyboard navigation:** every interactive element reachable and operable via keyboard alone, in a logical order.
- **Visible focus:** the focus ring defined in §5's Button spec is never removed for aesthetic reasons, anywhere in the app.
- **Reduced motion:** respects `prefers-reduced-motion` — animations (already "restrained" per Direction C) become instant/minimal for users who request it.
- **Semantic HTML:** real interactive elements (`<button>`, `<a>`, `<label>`), not div-based fakes — this is also what makes keyboard/screen-reader support possible in the first place, not a separate task.
- **Form labeling & error announcement:** every input has an associated label; validation errors are announced to assistive tech, not just shown visually in red.
- **Touch targets:** minimum 44×44px on mobile (already specified for Button in v1.0 §5.1; now stated as a system-wide rule, not a single-component note).
- **Screen-reader behavior:** dynamic content (new messages, notification badges, status changes) uses appropriate live-region behavior so updates are announced, not silently changed on-screen.

## 7. Sensitive data & local storage — new

**[CONFIRMED — added in v1.1]** Consistent with `09_DASHBOARD_UI_SPEC.md` §5's existing PWA rule ("no sensitive project, financial, or message content is indiscriminately cached"): this now explicitly extends to form-state persistence. Payment information, contract data, confidential project descriptions, and uploaded file contents are **never** persisted in `localStorage`/`sessionStorage`/IndexedDB merely for draft-recovery convenience. Non-sensitive, low-risk draft state (e.g., an in-progress *public* portfolio-entry draft a founder is writing) may be recovered where genuinely useful — sensitive categories are the exception carved out, not the default assumption.

## 8. Payment UX — MVP framing note

**[CONFIRMED — added in v1.1, cross-referencing `08_PAYMENT_COMMERCIAL_SPEC.md`]** Dalolx does not process payments in-platform in MVP. The mobile/desktop payment UX must reflect the actual flow — payment instructions → client copies details → pays externally (CBE/Telebirr/USDT/Payoneer) → returns to upload proof + transaction reference → manual verification — and must never visually imply "pay here on this page" in a way that suggests automated in-app payment processing that doesn't exist.
