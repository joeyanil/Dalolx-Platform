"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useMounted } from "@/hooks/useMounted";
import { ensureGsap } from "@/lib/gsap";
import { GSAP_DURATION, GSAP_EASE } from "@/components/foundations/motion/motion";

/**
 * NOT in the supplied source pack (only a prop-less "ThreeDPhotoCarousel" usage demo
 * was included, no implementation). Built to that brief — a rotating 3D ring — but
 * generic: it takes items + a card renderer, so it carries REAL service data instead
 * of stock photos (there are no real screenshots to show, and we don't invent them).
 *
 * Behaviour: auto-rotates slowly; drag/swipe to spin then snaps to the nearest card;
 * prev/next buttons and arrow keys; pauses on hover, focus and while off-screen; a
 * focused card is rotated to the front. Cards behind the front arc fade and stop
 * taking pointer events. Fewer than 3 items, or prefers-reduced-motion, or server
 * HTML / no-JS => a plain responsive grid of the same cards (fully readable, indexable).
 * USAGE: landing "What we do" — the service catalogue.
 */
interface Props<T extends { id: string }> {
  items: T[];
  renderCard: (item: T) => ReactNode;
  label: string;
  className?: string;
}

const CARD_W = 248;

export function ThreeDCarousel<T extends { id: string }>({ items, renderCard, label, className }: Props<T>) {
  const mounted = useMounted();
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const useRing = mounted && !reduced && items.length >= 3;

  if (!useRing) {
    return (
      <ul className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-3", className)}>
        {items.map((item) => (
          <li key={item.id} className="flex">
            {renderCard(item)}
          </li>
        ))}
      </ul>
    );
  }
  return <Ring items={items} renderCard={renderCard} label={label} className={className} />;
}

function Ring<T extends { id: string }>({ items, renderCard, label, className }: Props<T>) {
  const stageRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLUListElement>(null);
  const n = items.length;
  const step = 360 / n;
  const radius = Math.max(230, Math.round(CARD_W / 2 / Math.tan(Math.PI / n)) + 40);

  useEffect(() => {
    const stage = stageRef.current;
    const ring = ringRef.current;
    if (!stage || !ring) return;
    const gsap = ensureGsap();
    const faces = Array.from(ring.querySelectorAll<HTMLElement>("[data-face]"));

    // Lay the faces out around the ring — CSSOM writes (CSP-safe).
    faces.forEach((face, i) => {
      face.style.transform = `rotateY(${i * step}deg) translateZ(${radius}px)`;
    });

    const state = { rot: 0, vel: 0 };
    let dragging = false;
    let hover = false;
    let visible = true;
    let lastX = 0;
    let idleUntil = 0;

    const paint = () => {
      gsap.set(ring, { rotationY: state.rot });
      faces.forEach((face, i) => {
        const angle = (((i * step + state.rot) % 360) + 540) % 360 - 180; // -180..180, 0 = front
        const facing = Math.cos((angle * Math.PI) / 180);
        face.style.opacity = String(0.28 + 0.72 * Math.max(0, facing));
        face.style.pointerEvents = facing > 0.35 ? "auto" : "none";
        face.toggleAttribute("data-front", Math.abs(angle) < step / 2);
      });
    };

    const tick = (_t: number, dtMs: number) => {
      if (!visible) return;
      const now = performance.now();
      if (!dragging && !hover && now > idleUntil) state.rot -= 0.012 * dtMs; // ~12deg/s, drifts left
      paint();
    };
    gsap.ticker.add(tick);

    const snapTo = (target: number, fast = false) => {
      gsap.to(state, { rot: target, duration: fast ? GSAP_DURATION.base : GSAP_DURATION.slow, ease: GSAP_EASE.emphasis, overwrite: true });
    };
    const nearest = (rot: number) => Math.round(rot / step) * step;
    const go = (dir: 1 | -1) => {
      idleUntil = performance.now() + 4000;
      snapTo(nearest(state.rot) + dir * step, true);
    };

    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("a,button")) return; // let links/buttons click normally
      dragging = true;
      lastX = e.clientX;
      state.vel = 0;
      gsap.killTweensOf(state);
      stage.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      state.rot += dx * 0.35;
      state.vel = dx;
    };
    const onUp = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId);
      idleUntil = performance.now() + 4000;
      snapTo(nearest(state.rot + state.vel * 3));
    };
    const onEnter = () => (hover = true);
    const onLeave = () => (hover = false);
    const onFocusIn = (e: FocusEvent) => {
      hover = true;
      const face = (e.target as HTMLElement).closest<HTMLElement>("[data-face]");
      const i = face ? faces.indexOf(face) : -1;
      if (i < 0) return;
      // rotate the focused card to the front by the shortest way round
      const wanted = -i * step;
      const k = Math.round((state.rot - wanted) / 360);
      snapTo(wanted + k * 360, true);
    };
    const onFocusOut = () => (hover = false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") { e.preventDefault(); go(1); }
      if (e.key === "ArrowRight") { e.preventDefault(); go(-1); }
    };
    const io = new IntersectionObserver(([entry]) => { visible = entry?.isIntersecting ?? true; });
    io.observe(stage);

    stage.addEventListener("pointerdown", onDown);
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerup", onUp);
    stage.addEventListener("pointercancel", onUp);
    stage.addEventListener("pointerenter", onEnter);
    stage.addEventListener("pointerleave", onLeave);
    stage.addEventListener("focusin", onFocusIn);
    stage.addEventListener("focusout", onFocusOut);
    stage.addEventListener("keydown", onKey);
    const prev = stage.parentElement?.querySelector<HTMLButtonElement>("[data-ring-prev]");
    const next = stage.parentElement?.querySelector<HTMLButtonElement>("[data-ring-next]");
    const onPrev = () => go(1);
    const onNext = () => go(-1);
    prev?.addEventListener("click", onPrev);
    next?.addEventListener("click", onNext);

    // entrance: the ring spins in from the side, easing to rest
    state.rot = 80;
    gsap.to(state, { rot: 0, duration: GSAP_DURATION.hero, ease: GSAP_EASE.emphasis });

    return () => {
      gsap.ticker.remove(tick);
      gsap.killTweensOf(state);
      io.disconnect();
      stage.removeEventListener("pointerdown", onDown);
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerup", onUp);
      stage.removeEventListener("pointercancel", onUp);
      stage.removeEventListener("pointerenter", onEnter);
      stage.removeEventListener("pointerleave", onLeave);
      stage.removeEventListener("focusin", onFocusIn);
      stage.removeEventListener("focusout", onFocusOut);
      stage.removeEventListener("keydown", onKey);
      prev?.removeEventListener("click", onPrev);
      next?.removeEventListener("click", onNext);
    };
  }, [n, step, radius]);

  return (
    <div className={cn("relative", className)} role="region" aria-roledescription="carousel" aria-label={label}>
      <div
        ref={stageRef}
        className="relative mx-auto h-[360px] w-full cursor-grab select-none overflow-hidden [perspective:1300px] [touch-action:pan-y] active:cursor-grabbing"
      >
        <ul ref={ringRef} className="absolute left-1/2 top-1/2 h-0 w-0 [transform-style:preserve-3d]">
          {items.map((item) => (
            <li
              key={item.id}
              data-face
              className="absolute -ml-[124px] -mt-[150px] flex h-[300px] w-[248px] [backface-visibility:hidden]"
            >
              {renderCard(item)}
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-2 flex items-center justify-center gap-3">
        <button
          type="button"
          data-ring-prev
          aria-label="Previous service"
          className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-white/15 text-[#F6F4EF] transition-colors hover:border-[#F26B45] hover:text-[#F26B45] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F26B45]"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          data-ring-next
          aria-label="Next service"
          className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-white/15 text-[#F6F4EF] transition-colors hover:border-[#F26B45] hover:text-[#F26B45] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F26B45]"
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
