# 18A — Visual Reference System

Defines *how* a Gemini-generated image becomes a usable engineering artifact rather than just a pretty picture. Every reference image in this project is identified, scoped, and constrained by this schema before it's generated — never generated first and labeled after.

## 1. ID format

```
DALOLX-UI-{SURFACE}-{NUMBER}[-{VIEWPORT}]
```

- `SURFACE`: `PUBLIC` · `CLIENT` · `TEAM` · `OWNER` · `MSG` (messaging gets its own surface code since it spans client+team with near-identical UI, per `18` §6).
- `NUMBER`: zero-padded, sequential within a surface (`001`, `002`, ...), matching the anchor-screen numbering already used in `18`.
- `VIEWPORT` suffix: omitted for desktop (the default), `-M` for mobile (390px reference width), `-T` for tablet (1024px) where a screen's responsive behavior is complex enough to warrant a third reference (per `18`'s note that major screens get both desktop and mobile treatment at minimum).

Examples already assigned in `18`: `DALOLX-UI-PUBLIC-001` (Landing, desktop), `DALOLX-UI-PUBLIC-001-M` (Landing, mobile), `DALOLX-UI-TEAM-001` (Payment Verification, desktop-only — this screen is explicitly not mobile-optimized priority per `18` §7, so no `-M` variant is required at launch).

## 2. Required metadata per reference (filled in before generation, not after)

| Field | Purpose |
|---|---|
| **ID** | The identifier per §1 |
| **Screen** | Plain-language name, matching `18`'s heading |
| **Viewport** | Exact pixel width targeted (desktop `1440px` / tablet `1024px` / mobile `390px` — validated against `16` §4's breakpoints) |
| **Design system version** | Pins to `16_DESIGN_SYSTEM.md`'s version (currently v1.1) — if `16` changes materially, existing references are flagged for regeneration, not silently treated as still-accurate |
| **UX spec reference** | Points to the specific `17_UX_ARCHITECTURE.md` section governing this screen's flow/navigation |
| **Screen spec reference** | Points to the specific `18_UI_SCREEN_SPEC.md` section (all 18 template fields already defined there) |
| **Purpose** | One sentence: what this image is *for* (e.g., "visual implementation reference for the client dashboard's pending-action-first layout") |
| **Must show** | Explicit list of required content/states (e.g., "one active project, one milestone in review, unread message indicator") |
| **Must not show** | Explicit exclusions (e.g., "no admin controls, no fabricated client testimonials, no feature not yet in MVP scope") |
| **Do not invent** | Standing instruction, every reference, no exceptions: no invented statistics, client names, company logos, or capabilities beyond what `00_MASTER_PLATFORM_SPEC.md`/`18` actually define |

## 3. File naming & folder structure

```
/design
  /references
      DALOLX-UI-PUBLIC-001.png
      DALOLX-UI-PUBLIC-001-M.png
      DALOLX-UI-CLIENT-001.png
      ... (one file per ID, exact ID as filename)
  /components
      (cropped/isolated component references, if produced later — same ID convention
       with a component suffix, e.g. DALOLX-UI-CLIENT-001-milestone-card.png)
  /design-notes
      (any annotation/rationale notes that don't belong in the numbered doc set)
```

No reference image is ever added to `/design/references` without a corresponding row in `19_VISUAL_REFERENCE_INDEX.md` — the index is the source of truth for *what should exist*; the folder is just where the approved files live.

## 4. Approval state

Each reference tracks a simple state, recorded in `19`'s index table: `planned` (prompt written, not yet generated) → `generated` (image produced, not yet reviewed) → `approved` (matches spec, ready to guide implementation) → `rejected` (regenerate — reason logged) → `superseded` (a design-system change invalidated a previously-approved reference). An implementer should only treat `approved` references as authoritative; `generated`-but-unreviewed images are not yet trustworthy inputs.
