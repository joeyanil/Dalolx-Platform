# Dalolx Design System (signed-in areas + auth)

Built from the owner's three reference images (the clay **foundations sheet**, the **UI/UX design-system brief**, the **app flow**) and the KSS clay library, re-coloured for Dalolx. The public marketing site has its own palette (warm paper, ink islands, one ember accent; see `SITE` in `src/lib/brand.ts`); this system governs auth screens, the client / team / owner portals and every shared component they use.

## 1. Principles
1. **Light comes from the top.** Raised things have a soft drop shadow below, a dark inset along the bottom edge (thickness) and a light inset along the top edge (sheen).
2. **State = depth.** Rest = raised · hover = lifts 2px · pressed = sinks · selected = accent fill · disabled = flat + 55% opacity.
3. **Colour is never the only signal.** Status uses shape + word + colour (filled dot / ring / dashed ring, plus the label).
4. **Only `transform` and `opacity` animate.** Motion ≤ 520ms, spring on press and nav, everything off under `prefers-reduced-motion`.
5. **Every screen answers three questions:** where am I, what needs me, what can I do next.
6. **Plain words.** The copy is written to a person, passes the Humanizer checks (no filler openers, no forced triads, no "seamless/robust/leverage"), and never states a fact the product does not know.

## 2. Foundations (matches the sheet)
| Token | Values |
|---|---|
| Layers | **Base** (page, `dash-bg`) · **Raised** (`.clay`) · **Inset** (`.clay-well`: inputs, tracks, chart bed) · **Pressed** (`.clay-press:active`) |
| Elevation | L1 flat (rows) · L2 hover (lift 2px) · L3 raised (cards) · L4 modal (dialog, sheet) · L5 popover (menus, bell) |
| Radius | 4 chip · 8 small control · 12 input/row · 16 card-small · 24 card/panel · full (pills, avatars) |
| Border | 1px hairline (`dash-line`) · 2px regular (focus/selected) · 4px thick (progress track) |
| Icons | 16 inline · 20 controls · 24 navigation; stroke 2; `currentColor`; decorative icons `aria-hidden` |
| Spacing | 4pt grid: 4 8 12 16 24 32 40 48 64 |
| Targets | ≥ 44×44 for anything tappable |
| Focus | 3px accent ring, 3px offset, never removed |

### Colour (tokens in `globals.css` `.dash`, both themes)
Dark (default) — bg `#0B0E17` · card `#151B2D` · soft `#1B2238` · well `#090C14` · text `#F4F7FC` / `#AAB4CC` / `#8793AE` · line `#28314E` · **accent cyan `#5CE3FC`** (ink `#06222A`) · good `#4CD08A` · warn `#F2B04A` · crit `#FF7A6B`.
Light — bg `#E8EDF8` · card `#F7F9FE` · well `#DEE5F4` · text `#0E1426` / `#424E6B` · accent indigo `#3F4FE0` (ink white) · good `#18804D` · warn `#9A5B12` · crit `#C0392B`.
Brand gradient (logo): cyan → blue `#5A7BFF` → violet → pink; used only in the logo and the nav bubble.

### Type
Inter for UI, JetBrains Mono for ids/amounts in tables, Noto Sans Ethiopic for Amharic. Scale: display 40/44 · h1 32/38 · h2 24/30 · h3 20/26 · body 16/24 · body-sm 14/20 · caption 12/16. Weights 400/500/600/700/900 (display only).

## 3. Components (all in `src/components`, all server/client safe, none takes a function prop across the boundary)
| Group | Components | Notes |
|---|---|---|
| Surfaces | `Card`, `KpiCard`, `ChartCard`, `Panel` | clay raised; `interactive` adds press |
| Controls | `Button` (primary / secondary / ghost / danger), `IconButton`, `Input`, `Textarea`, `Select`, `Checkbox`, `Radio`, `Switch`, `Slider`, `SearchField` | inset wells, 12px radius, label above, hint + error wired by `aria-describedby` |
| Navigation | sidebar, bubble bottom bar + More sheet, `Tabs`, `Breadcrumbs`, `Stepper`, `Pagination` | tabs are real links or buttons with `aria-selected` |
| Data display | `DataTable` (sort, search, filter, pagination; becomes cards on phones), `Timeline`, `StatusBadge`, `FileTile`, `ProgressBar`, `AvatarStack`, `Avatar` | numbers use tabular figures |
| Feedback | `Toast` stack, `AlertBanner`, `ConfirmDialog`, `EmptyState` (what + why + next step), `Skeleton` rows, `Spinner`, `LinearProgress`, error boundary with retry | |
| Global | quick-jump search (`/`), "+ New" quick action, notification bell, per-page help drawer, welcome checklist | |

## 4. Patterns
- **Page frame:** `PageHeader` (title, one-line purpose, primary action) → optional alert banner → content. One primary action per screen.
- **Lists:** table on desktop, stacked cards on phones; empty state offers the next step; filters live above the list and are reflected in the URL.
- **Detail pages:** header with status + next action, tabs for sections, timeline for history.
- **Forms:** one column, labels above, inline validation on blur, a summary on submit failure, draft kept where it is long, success → toast + move on.
- **Destructive actions:** confirm dialog that names the thing; never the default button.
- **Loading:** skeleton shaped like the content; errors say what happened and offer retry.

## 5. App flow (from the flow image) — implemented
Splash/landing (public home) → **Sign up** → **Verify email** (spam tip, resend with cooldown, change email) → **Onboarding** (welcome checklist on the client home: complete profile → send the first request → review the quote → pay the deposit) → **Home** (KPIs, needs-attention, active projects). Team and owner get their own first-run checklist.

## 6. Accessibility floor
Contrast ≥ 4.5:1 for text in both themes; visible focus; keyboard path for every control; dialogs trap focus and return it; live regions for toasts and async results; `prefers-reduced-motion` and `prefers-reduced-transparency` honoured; no inline `style` attributes in server output (CSP).

## Portal motion layer
Shared pieces in `src/components/dashboard/ui/`: `CountUp` (numbers count up in view, final value is in the markup), `Reveal` (below-the-fold blocks rise in; `delay` prop), `Tick` (an SVG check that draws itself). CSS in `globals.css` under `.dash`: `clay-lift`, `bar-grow`, `dash-shimmer`, `dash-breathe`, `dash-ping`, `auth-shake`. Rules: transform and opacity only, off under reduced motion, tap targets at least 44px.
