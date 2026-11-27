"use client";

import { useEffect } from "react";
import "./dalolx-intro.css";
import { INTRO_HTML, SPRITE_HTML } from "./markup";

/**
 * The dalolx opening sequence. Mounted on the public landing page only (not portals, not other pages).
 * First visit in a session: the full intro. Later visits: the same sequence, sped up (the package's own "short" mode).
 * Reduced motion and ?dx-intro=off are honoured by the package. If the script never starts, a CSS timer in the stylesheet
 * hides the overlay, so the page can never be stuck behind it. GSAP comes from the site's own bundle (no CDN, CSP-safe).
 */
export function DalolxIntro() {
  useEffect(() => {
    let cancelled = false;
    document.documentElement.classList.add("dx-lock");
    (async () => {
      try {
        const [{ gsap }] = await Promise.all([import("gsap"), import("./dalolx-intro.js")]);
        if (cancelled) return;
        (window as unknown as { gsap: unknown }).gsap = gsap;
        const api = (window as unknown as { DalolxIntro?: { init: (o: object) => void } }).DalolxIntro;
        api?.init({ removeOnComplete: false, inert: "main, header", fonts: [] });
      } catch {
        document.documentElement.classList.remove("dx-lock");
        document.documentElement.classList.add("dx-failsafe");
      }
    })();
    return () => {
      cancelled = true;
      document.documentElement.classList.remove("dx-lock");
      (window as unknown as { DalolxIntro?: { destroy: () => void } }).DalolxIntro?.destroy();
    };
  }, []);

  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: SPRITE_HTML }} />
      <div dangerouslySetInnerHTML={{ __html: INTRO_HTML }} />
    </>
  );
}
