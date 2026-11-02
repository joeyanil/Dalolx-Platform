"use client";

import { useRef, type ElementType } from "react";
import { useIsoLayoutEffect } from "@/hooks/useMounted";
import { ensureGsap, SplitText, whenMotionAllowed } from "@/lib/gsap";
import { GSAP_DURATION, GSAP_EASE, GSAP_STAGGER } from "@/components/foundations/motion/motion";

/**
 * SplitText line-mask headline reveal (ui-ux-pro-max gsap rules: headlines only,
 * autoSplit so it re-splits on resize/font load, and REVERT on cleanup so the DOM
 * is restored). The real heading text is in the SSR HTML, so SEO and no-JS are
 * unaffected; SplitText also sets an aria-label so assistive tech reads it once.
 * Keep headings short — splitting long paragraphs is a performance and a11y cost.
 */
export function SplitHeading({
  as: Tag = "h2",
  children,
  className,
  id,
  start = "top 88%",
}: {
  as?: ElementType;
  children: string;
  className?: string;
  id?: string;
  start?: string;
}) {
  const ref = useRef<HTMLElement>(null);

  useIsoLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const gsap = ensureGsap();
    let split: { revert: () => void } | undefined;
    const stop = whenMotionAllowed(() => {
      const instance = SplitText.create(el, {
        type: "lines",
        mask: "lines",
        autoSplit: true,
        onSplit: (self: { lines: Element[] }) =>
          gsap.from(self.lines, {
            yPercent: 110,
            duration: GSAP_DURATION.slow,
            ease: GSAP_EASE.emphasis,
            stagger: GSAP_STAGGER.tight,
            scrollTrigger: { trigger: el, start, once: true },
          }),
      });
      split = instance;
      return () => instance.revert();
    });
    return () => {
      stop();
      split?.revert();
    };
  }, [start]);

  return (
    <Tag ref={ref} id={id} className={className}>
      {children}
    </Tag>
  );
}
