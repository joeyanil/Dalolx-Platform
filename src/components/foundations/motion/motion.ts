/**
 * Centralized motion tokens. Nothing outside this file should hard-code a
 * duration or easing curve — per the motion addendum's own §3 rule.
 */
export const DURATION = {
  instant: 80,
  micro: 120,
  fast: 160,
  normal: 220,
  medium: 280,
  slow: 360,
  emphasis: 420,
} as const;

export const EASING = {
  standard: "cubic-bezier(0.2, 0, 0, 1)",
  enter: "cubic-bezier(0, 0, 0.2, 1)",
  exit: "cubic-bezier(0.4, 0, 1, 1)",
  emphasis: "cubic-bezier(0.16, 1, 0.3, 1)",
} as const;

export type DurationToken = keyof typeof DURATION;
export type EasingToken = keyof typeof EASING;

export function transition(properties: string[], duration: DurationToken, easing: EasingToken): string {
  return properties.map((p) => `${p} ${DURATION[duration]}ms ${EASING[easing]}`).join(", ");
}

/**
 * GSAP-flavoured tokens for the PUBLIC marketing surface only (Phase 9).
 * Same rule as above — nothing in src/components/marketing hard-codes a
 * duration or ease; it reads these. Seconds (GSAP's unit), not ms.
 *
 * The dashboards stay on the restrained CSS tokens above; the public site is
 * the one place the founder explicitly asked for expressive motion.
 */
export const GSAP_DURATION = {
  fast: 0.35,
  base: 0.7,
  slow: 1.1,
  hero: 1.4,
} as const;

export const GSAP_EASE = {
  out: "power3.out",
  emphasis: "expo.out",
  inOut: "power2.inOut",
  soft: "sine.inOut",
} as const;

export const GSAP_STAGGER = { tight: 0.06, base: 0.1, loose: 0.16 } as const;
