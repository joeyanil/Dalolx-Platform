"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatedLogoMark } from "@/components/brand/AnimatedLogoMark";
import { ensureGsap, ScrollTrigger } from "@/lib/gsap";
import { cn } from "@/lib/cn";
import { decideMotionTier, detectMotionFacts, type MotionDecision } from "@/lib/motion/tier";
import type { HeroScene } from "./scene";

/**
 * The hero logo: ALWAYS a real SVG mark first, upgraded to a live three.js scene only when the device earns it.
 *
 *   data-scene="static"   server render and every non-3D tier (none / lite) — the animated SVG mark is the logo
 *   data-scene="loading"  tier is full; the scene chunk is being fetched/initialised (SVG still showing)
 *   data-scene="live"     first WebGL frame drawn; the canvas has crossfaded in over the SVG
 *   data-scene="failed"   the scene bailed (too slow, context lost, error) and was torn down; the SVG is back
 *
 * three.js is imported with `import("./scene")` ONLY — never statically — and only after (a) the browser is idle and (b) the hero is
 * actually on screen, so it costs nothing to a visitor who bounces, scrolls past, or has motion turned down.
 *
 * SIZE: the root has a definite size (aspect-square + full width) and the static logo's wrapper is `block aspect-square h-[68%]`
 * inside an absolutely-positioned flex box. A percentage height inside an auto-height inline box once computed to 0×0 and made
 * the logo invisible in every non-3D state. No inline styles: the production CSP ignores them.
 */
type SceneState = "static" | "loading" | "live" | "failed";

export function HeroLogoScene({ className }: { className?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<SceneState>("static");
  const [decision, setDecision] = useState<MotionDecision | null>(null);
  const [bailReason, setBailReason] = useState<string | null>(null);

  // 1) Decide the tier on the client, and re-decide live if the visitor flips their reduced-motion preference.
  useEffect(() => {
    const decide = () => setDecision(decideMotionTier(detectMotionFacts()));
    decide();
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    mq.addEventListener("change", decide);
    return () => mq.removeEventListener("change", decide);
  }, []);

  const wantScene = decision?.tier === "full";
  const quality = decision?.quality ?? "medium";

  // 2) Load and run the scene when wanted; tear it down when not.
  useEffect(() => {
    const root = rootRef.current;
    const host = hostRef.current;
    if (!wantScene || !root || !host) {
      setState((s) => (s === "live" || s === "loading" ? "static" : s));
      return;
    }
    let cancelled = false;
    let scene: HeroScene | null = null;
    let canvas: HTMLCanvasElement | null = null;
    let visible = false;
    let idle = false;
    let started = false;
    let scrollTrigger: ScrollTrigger | undefined;

    const teardown = () => {
      scrollTrigger?.kill();
      scrollTrigger = undefined;
      scene?.dispose();
      scene = null;
      canvas?.remove();
      canvas = null;
    };

    const start = async () => {
      if (started || cancelled || !visible || !idle) return;
      started = true;
      setState("loading");
      try {
        const mod = await import("./scene");
        if (cancelled) return;
        // A WebGL canvas can never switch context type or recover from a lost context, so each run gets a fresh canvas.
        canvas = document.createElement("canvas");
        canvas.className = "absolute inset-0 h-full w-full";
        host.appendChild(canvas);
        scene = mod.createHeroScene({
          canvas,
          container: root,
          quality,
          onFirstFrame: () => !cancelled && setState("live"),
          onBail: (reason) => {
            if (cancelled) return;
            teardown();
            setBailReason(reason);
            setState("failed");
          },
        });
        const gsap = ensureGsap();
        void gsap; // plugin registration side effect
        scrollTrigger = ScrollTrigger.create({
          trigger: root,
          start: "top top",
          end: "bottom top",
          onUpdate: (self) => scene?.setScrollProgress(self.progress),
        });
      } catch {
        if (!cancelled) {
          teardown();
          setBailReason("error");
          setState("failed");
        }
      }
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = !!entry?.isIntersecting;
        if (visible) {
          scene?.resume();
          void start();
        } else {
          scene?.pause();
        }
      },
      { threshold: 0.05 },
    );
    io.observe(root);

    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void });
    const markIdle = () => {
      idle = true;
      void start();
    };
    const idleHandle = ric.requestIdleCallback ? ric.requestIdleCallback(markIdle, { timeout: 1500 }) : window.setTimeout(markIdle, 300);

    return () => {
      cancelled = true;
      io.disconnect();
      if (ric.cancelIdleCallback && ric.requestIdleCallback) ric.cancelIdleCallback(idleHandle);
      else window.clearTimeout(idleHandle);
      teardown();
    };
  }, [wantScene, quality]);

  return (
    <div
      ref={rootRef}
      className={cn("group relative aspect-square w-full", className)}
      data-hero-scene
      data-scene={state}
      data-tier={decision?.tier ?? "pending"}
      data-tier-reason={decision?.reason ?? "pending"}
      {...(bailReason ? { "data-bail-reason": bailReason } : {})}
    >
      {/* Static (and fallback) logo. Definite size on the wrapper — see the SIZE note above. */}
      <div className="absolute inset-0 flex items-center justify-center transition-opacity duration-700 group-data-[scene=live]:opacity-0">
        <div className="block aspect-square h-[68%]">
          <AnimatedLogoMark title="Dalolx" />
        </div>
      </div>
      {/* The canvas is appended here imperatively; it fades in once the first frame exists. */}
      <div ref={hostRef} aria-hidden="true" className="absolute inset-0 opacity-0 transition-opacity duration-700 group-data-[scene=live]:opacity-100" />
    </div>
  );
}
