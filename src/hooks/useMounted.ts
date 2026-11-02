"use client";
import { useEffect, useLayoutEffect, useState } from "react";

/** useLayoutEffect on the client, useEffect during SSR (avoids the React SSR warning). */
export const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * False on the server and during hydration, true once mounted.
 *
 * WHY THIS EXISTS (CSP): middleware.ts ships `style-src 'self' 'nonce-…'` with
 * NO 'unsafe-inline' — deliberately, per the security doc §3. A browser
 * therefore ignores every server-rendered `style="…"` ATTRIBUTE, while styles
 * set afterwards through the CSSOM (what React does for client-rendered
 * elements, and what GSAP/motion do) are allowed. The expressive components
 * that position themselves with inline styles (card stacks, 3D rings, sliders)
 * render an honest static/SEO version on the server and swap to the
 * interactive version only after this flips true.
 */
export function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}
