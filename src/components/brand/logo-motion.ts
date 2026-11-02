/**
 * Logo motion (Anime.js v4). Loaded ONLY by dynamic import from AnimatedLogoMark, so Anime.js stays out of the initial bundle.
 *
 * The SVG is server-rendered in its FINAL state with class `logo-intro-pending` (hidden by CSS, with a CSS-only 1.6 s fail-safe in
 * globals.css so the logo can never stay invisible if JS fails). `playLogoIntro` puts the arms in their start pose, removes that
 * class, and animates them home: each arm starts pushed out along its own `outward` vector, smaller and rotated, then springs in.
 *
 * CSP NOTE: everything here goes through the CSSOM (`el.style.x = …`, which the enforcing style-src permits) — never
 * `setAttribute("style", …)` or inline style markup, which would be blocked.
 */
import { ARMS } from "@/lib/motion/mark-geometry";
import { decideMotionTier, detectMotionFacts } from "@/lib/motion/tier";

const START_OFFSET = 26; // kit units the arms start away from home
const START_SCALE = 0.55;
const START_ROTATE = 40; // degrees, alternating sign per arm
const STAGGER_MS = 90; // plain index delays (i * 90) — the stagger() helper's types are awkward
const INTRO_EASE = "outElastic(1,.72)";

function armsOf(svg: SVGSVGElement): SVGPathElement[] {
  return Array.from(svg.querySelectorAll<SVGPathElement>("path[data-arm]")).sort((a, b) => Number(a.dataset.arm) - Number(b.dataset.arm));
}

function prepare(el: SVGPathElement) {
  el.style.transformBox = "fill-box";
  el.style.transformOrigin = "center";
}

/** Kit y is DOWN, ARMS.outward is y-UP, so flip the y component when converting to a translation in kit space. */
function startPose(i: number) {
  const o = ARMS[i]!.outward;
  return { x: o[0] * START_OFFSET, y: -o[1] * START_OFFSET, rotate: (i % 2 === 0 ? 1 : -1) * START_ROTATE };
}

export async function playLogoIntro(svg: SVGSVGElement): Promise<void> {
  const tier = decideMotionTier(detectMotionFacts()).tier;
  const arms = armsOf(svg);
  if (tier === "none" || arms.length !== ARMS.length) {
    svg.classList.remove("logo-intro-pending");
    return;
  }
  const { animate } = await import("animejs");
  arms.forEach((el, i) => {
    prepare(el);
    const p = startPose(i);
    el.style.opacity = "0";
    el.style.transform = `translate(${p.x}px, ${p.y}px) scale(${START_SCALE}) rotate(${p.rotate}deg)`;
  });
  // Pose is set — now it is safe to show the svg (the arms are individually hidden by opacity 0 until their own animation starts).
  svg.classList.remove("logo-intro-pending");
  arms.forEach((el, i) => {
    const p = startPose(i);
    animate(el, {
      translateX: [p.x, 0],
      translateY: [p.y, 0],
      scale: [START_SCALE, 1],
      rotate: [p.rotate, 0],
      opacity: [0, 1],
      delay: i * STAGGER_MS,
      duration: 1100,
      ease: INTRO_EASE,
    });
  });
}

/** A short "breathing" pulse on hover/focus. Returns a cleanup function. */
export async function attachLogoHover(svg: SVGSVGElement, target: HTMLElement = svg.parentElement ?? (svg as unknown as HTMLElement)): Promise<() => void> {
  if (decideMotionTier(detectMotionFacts()).tier === "none") return () => {};
  const { animate } = await import("animejs");
  const arms = armsOf(svg);
  arms.forEach(prepare);
  const pulse = () => {
    arms.forEach((el, i) => {
      animate(el, { scale: [1, 1.08, 1], duration: 520, delay: i * 40, ease: "inOutSine" });
    });
  };
  target.addEventListener("pointerenter", pulse);
  target.addEventListener("focusin", pulse);
  return () => {
    target.removeEventListener("pointerenter", pulse);
    target.removeEventListener("focusin", pulse);
  };
}
