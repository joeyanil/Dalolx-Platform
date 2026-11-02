# 21 — Phase 9: source-component map & motion plan

Where every supplied component lives on the Dalolx public site, what was changed from the
original, and what had to be written because the original wasn't in the pack.

## Placement map

| Supplied component | Dalolx placement | Origin |
|---|---|---|
| **DepthText** ("Elevate") | The **"Dalolx" wordmark in the landing hero — nowhere else** (founder direction) | Ported 1:1 |
| **SilkAurora** (WebGL) | Landing hero background, recoloured warm-black + gold | Ported 1:1 (GLSL untouched) |
| **Typewriter** | Hero line cycling through **real** `services` names | Written (usage-only in pack) |
| **ScrollBasedVelocity** | Service-name marquee between hero and "What we do" | Ported 1:1 |
| **3D Carousel** | Landing "What we do" — service catalogue as a 3D ring | Written (usage-only in pack); takes real data |
| **ScrollSplitCard** | Landing "How a project runs" (the site's only pinned section), md+ only | Ported 1:1 |
| **GradientButtonGroup** | Primary desktop navigation pill (sliding gold indicator) | Written (usage-only in pack); theme-toggle omitted |
| **FloatingPanel** | Site-wide "Quick brief" → hands off to `/contact?brief=` | Primitives written (pack had only example consumers) |
| **SlideCommit** | "Slide to send request" on the `/contact` intake form | Ported 1:1 (+ tap alternative) |
| **OrbitCardStack** | About page team, from real `team_members` rows | Ported 1:1; fabricated default people removed |

## GSAP inventory (`src/lib/gsap.ts` is the single registration point)

Hero intro timeline + one scrubbed aurora parallax · `Reveal` (ScrollTrigger stagger, once) ·
`SplitHeading` (SplitText line masks, `autoSplit`, reverted on cleanup) · `MagneticLink`
(`quickTo`, fine pointers only) · nav pill indicator/hover ghost · header hide-on-scroll-down /
show-on-scroll-up / show-on-focus · mobile menu stagger · 3D ring ticker, drag-snap and
entrance · quick-brief pop-in · intake success. Durations/eases/staggers come from
`GSAP_*` tokens in `foundations/motion/motion.ts`; nothing hard-codes a number.

Rules applied (from the `ui-ux-pro-max` skill): SplitText only on short headings; every
tween is created inside `gsap.context`/`matchMedia` and reverted on unmount; **one** pinned
section; content is visible with no JS; `prefers-reduced-motion` always yields a complete,
static, readable page; heavy components (`SilkAurora`, `ScrollSplitCard`, `OrbitCardStack`,
quick-brief) are `next/dynamic`-loaded.

## Why several components render twice (server list -> client experience)

`middleware.ts` ships `style-src 'self' 'nonce-…'` with **no `'unsafe-inline'`**. Browsers
ignore server-rendered `style="…"` attributes under that policy, but allow the CSSOM writes
React/GSAP/motion perform on the client. Components that position themselves inline (card
stacks, the 3D ring, the slider, DepthText's depth layers) therefore render an honest static
version on the server and upgrade after mount (`useMounted`). This also gives crawlers and
no-JS visitors real content. `tests/unit/public/ssr-csp-safety.test.tsx` enforces it.

## Honesty rules honoured

No invented team, clients, testimonials, screenshots, stats or capabilities. Marquee,
typewriter and ring use `services` rows only (typewriter/marquee exclude `coming_soon`).
Portfolio tiles are typographic monograms because there is no public media pipeline yet.
Testimonials require `visibility='public'` **and** `client_consent_given` (RLS only checks the
former). Security-testing services carry the authorised-engagement notice.
