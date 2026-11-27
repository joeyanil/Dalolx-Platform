/**
 * Scroll-driven "split card" stage, driven by GSAP ScrollTrigger (pinned and scrubbed). One flat picture splits into three cards,
 * the cards overlap, flip over 180° to show a step each, then lift to reveal a closing line. The choreography (ranges below are
 * shares of the scroll distance) is unchanged from the original source; only the engine is now GSAP, like the rest of the site.
 *
 * Colours and the picture are applied with GSAP at mount (no inline style attributes in the server HTML, which the CSP forbids).
 * USAGE: "How a project runs" (landing), md+ screens with motion allowed only; ProcessSection renders plain cards otherwise.
 */
"use client";

import { useRef } from "react";
import { useIsoLayoutEffect } from "@/hooks/useMounted";
import { cn } from "@/lib/cn";
import { ensureGsap } from "@/lib/gsap";

// Local film-grain (the page's CSP only allows same-origin and data: images).
const GRAIN =
  "url(\"data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.55'/%3E%3C/svg%3E\")";

interface ScrollSplitCardItem {
  title: string;
  description: string;
  bgColor: string;
  textColor: string;
  icon?: React.ReactNode;
}

interface ScrollSplitCardProps {
  className?: string;
  imageSrc: string;
  cards: ScrollSplitCardItem[];
  /** Small hint shown before scrolling starts. */
  startText?: string;
  /** Closing line revealed at the end of the scroll. */
  endText?: string;
}

const RADII_FLAT = ["16px 0px 0px 16px", "0px 0px 0px 0px", "0px 16px 16px 0px"];
const ROUND = "16px 16px 16px 16px";
const SHADOW_FLAT = "inset 0 1px 1px rgba(255,255,255,0), inset 0 -24px 48px rgba(0,0,0,0), 0 25px 50px -12px rgba(0,0,0,0)";
const SHADOW_RAISED = "inset 0 1px 1px rgba(255,255,255,0.2), inset 0 -24px 48px rgba(0,0,0,0.4), 0 25px 50px -12px rgba(0,0,0,0.4)";

export function ScrollSplitCard({ className, imageSrc, cards, startText = "Scroll", endText = "" }: ScrollSplitCardProps) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  useIsoLayoutEffect(() => {
    const el = root.current;
    const pinEl = stage.current;
    if (!el || !pinEl) return;
    const gsap = ensureGsap();
    const ctx = gsap.context(() => {
      const q = gsap.utils.selector(el);
      const wraps = q("[data-wrap]");
      const fronts = q("[data-front]");
      const backs = q("[data-back]");
      const images = q("[data-image]");
      const track = q("[data-track]");
      const startEl = q("[data-start]");
      const endEl = q("[data-end]");

      // Starting look: one flat picture cut into three.
      wraps.forEach((w, i) => gsap.set(w, { zIndex: i, transformStyle: "preserve-3d", transformOrigin: "50% 50%" }));
      gsap.set(track, { transformStyle: "preserve-3d" });
      fronts.forEach((f, i) => gsap.set(f, { zIndex: 2, borderRadius: RADII_FLAT[i], boxShadow: SHADOW_FLAT }));
      images.forEach((im, i) => gsap.set(im, { left: `${-100 * i}%`, backgroundImage: `url(${imageSrc})`, backgroundSize: "100% 100%", backgroundPosition: "center" }));
      backs.forEach((b, i) => {
        const card = cards[i];
        gsap.set(b, { rotationY: 180, zIndex: 1, backgroundColor: card?.bgColor, color: card?.textColor, borderRadius: RADII_FLAT[i], boxShadow: SHADOW_FLAT });
      });
      gsap.set(el.querySelectorAll("[data-grain]"), { backgroundImage: GRAIN, backgroundRepeat: "repeat" });
      gsap.set(endEl, { opacity: 0, y: 40 });

      // One scrubbed timeline of length 1; the numbers are scroll shares.
      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: { trigger: el, start: "top top", end: "+=400%", pin: pinEl, scrub: 0.6, anticipatePin: 1, invalidateOnRefresh: true },
      });
      tl.to(startEl, { opacity: 0, y: 20, duration: 0.1 }, 0)
        // 0 → 0.4: the three pieces separate and the group shrinks a little; 0.4 → 0.8: they close up again
        .to(wraps[0]!, { x: -48, duration: 0.4 }, 0).to(wraps[0]!, { x: -24, duration: 0.4 }, 0.4)
        .to(wraps[2]!, { x: 48, duration: 0.4 }, 0).to(wraps[2]!, { x: 24, duration: 0.4 }, 0.4)
        .to(track, { scale: 0.9, duration: 0.4 }, 0)
        // 0 → 0.2: round the corners and raise the edges
        .to([...fronts, ...backs], { borderRadius: ROUND, boxShadow: SHADOW_RAISED, duration: 0.2 }, 0)
        // 0.4 → 0.8: flip over 180°, tipped slightly
        .to(wraps, { rotationY: 180, duration: 0.4 }, 0.4)
        .to(wraps[0]!, { rotation: 6, duration: 0.4 }, 0.4)
        .to(wraps[2]!, { rotation: -6, duration: 0.4 }, 0.4)
        // 0.8 → 1: lift the cards and show the closing line
        .to(track, { y: -200, duration: 0.2 }, 0.8)
        .to(endEl, { opacity: 1, y: 0, duration: 0.2 }, 0.8);
    }, el);
    return () => ctx.revert();
  }, [cards, imageSrc]);

  return (
    <div ref={root} className={cn("relative w-full", className)}>
      <div ref={stage} className="relative flex h-[100svh] w-full items-center justify-center overflow-hidden [perspective:1200px]">
        <div data-start className="absolute left-0 right-0 top-[20%] text-center">
          <p className="text-sm font-medium uppercase tracking-widest text-pub-text-3">{startText}</p>
        </div>

        <div data-track className="relative flex h-[400px] w-full max-w-4xl px-4">
          {cards.slice(0, 3).map((card, i) => (
            <div key={i} data-wrap className="relative h-full flex-1">
              {/* Front: its slice of the one picture */}
              <div data-front className="absolute inset-0 overflow-hidden [backface-visibility:hidden]">
                <div data-image className="absolute inset-0 h-full w-[300%]" />
              </div>
              {/* Back: the step */}
              <div data-back className="absolute inset-0 flex flex-col justify-end overflow-hidden border border-white/5 p-8 [backface-visibility:hidden]">
                <div data-grain className="pointer-events-none absolute inset-0 opacity-20 mix-blend-overlay" />
                <div className="relative z-10 mb-auto">{card.icon}</div>
                <h3 className="relative z-10 mb-4 text-2xl font-medium leading-tight">{card.title}</h3>
                <p className="relative z-10 text-sm opacity-80">{card.description}</p>
              </div>
            </div>
          ))}
        </div>

        <div data-end className="absolute bottom-[20%] left-0 right-0 text-center">
          <p className="text-3xl font-medium tracking-tight text-pub-text">{endText}</p>
        </div>
      </div>
    </div>
  );
}
