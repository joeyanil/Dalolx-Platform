"use client";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

/**
 * Single registration point for GSAP plugins. Every marketing component
 * imports gsap FROM HERE, never from "gsap" directly, so plugins are
 * registered exactly once and only ever on the client.
 */
let registered = false;
export function ensureGsap() {
  if (!registered && typeof window !== "undefined") {
    gsap.registerPlugin(ScrollTrigger, SplitText);
    registered = true;
  }
  return gsap;
}

/** Runs `setup` only when the visitor has NOT asked for reduced motion (motion addendum §32). */
export function whenMotionAllowed(setup: () => void | (() => void)) {
  const g = ensureGsap();
  const mm = g.matchMedia();
  mm.add("(prefers-reduced-motion: no-preference)", () => setup());
  return () => mm.revert();
}

export { gsap, ScrollTrigger, SplitText };
