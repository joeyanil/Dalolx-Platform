"use client";

import { useEffect } from "react";
import { ensureGsap, ScrollTrigger } from "@/lib/gsap";

/**
 * Keeps the scroll animations lined up with the page as it really is.
 *
 * Scroll-triggered reveals measure where each block sits when the page first loads. Some blocks change height right
 * afterwards (a list that becomes a 3D ring, fonts that finish loading, images that arrive), which moves everything below
 * and leaves those blocks waiting for a scroll position that no longer matches — so they can stay invisible until the
 * visitor scrolls far past them. This re-measures whenever the page's height really changes. It draws nothing.
 */
export function ScrollTriggerSync() {
  useEffect(() => {
    ensureGsap();
    let last = document.documentElement.scrollHeight;
    let timer: number | undefined;
    const settle = () => {
      const height = document.documentElement.scrollHeight;
      if (Math.abs(height - last) > 2) {
        last = height;
        ScrollTrigger.refresh();
      }
    };
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(settle, 150);
    });
    observer.observe(document.body);
    document.fonts?.ready.then(() => {
      last = document.documentElement.scrollHeight;
      ScrollTrigger.refresh();
    }).catch(() => undefined);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);
  return null;
}
