/**
 * Motion tiers — how much animation THIS visitor on THIS device gets.
 *
 * Principle (Phase 12 brief, workstream D): motion must never cost speed, accessibility or reliability. So the 3D hero is a
 * progressive enhancement chosen per device, and it can retreat at runtime if the device turns out to be slower than it looked.
 *
 *   none  — the visitor asked for reduced motion. Static logo, no animation of any kind (WCAG 2.3.3, motion addendum §32).
 *   lite  — CSS/SVG motion only (Anime.js logo intro, GSAP text). No WebGL scene. Data-saver, low-memory, few-core or no-WebGL devices.
 *   full  — everything, with a quality level that sets particle count and pixel ratio.
 *
 * `decideMotionTier` is a pure function of facts so it is fully testable; `detectMotionFacts` is the only browser-touching part.
 */
export type MotionTier = "none" | "lite" | "full";
export type MotionQuality = "medium" | "high";

export interface MotionFacts {
  reducedMotion: boolean;
  saveData: boolean;
  /** navigator.deviceMemory (GB). Undefined where the browser hides it (Safari, Firefox) — treated as CAPABLE, not as weak. */
  deviceMemory?: number;
  /** navigator.hardwareConcurrency. Undefined/0 where hidden — treated as CAPABLE. */
  hardwareConcurrency?: number;
  webgl: boolean;
  coarsePointer: boolean;
  viewportWidth: number;
}

export interface MotionDecision {
  tier: MotionTier;
  /** Only meaningful when tier === "full". */
  quality: MotionQuality;
  /** Why — surfaced as data-tier-reason for debugging and asserted by tests. */
  reason: string;
}

export function decideMotionTier(f: MotionFacts): MotionDecision {
  if (f.reducedMotion) return { tier: "none", quality: "medium", reason: "reduced-motion" };
  if (f.saveData) return { tier: "lite", quality: "medium", reason: "save-data" };
  if (f.deviceMemory !== undefined && f.deviceMemory <= 2) return { tier: "lite", quality: "medium", reason: "low-memory" };
  if (f.hardwareConcurrency !== undefined && f.hardwareConcurrency > 0 && f.hardwareConcurrency <= 2) {
    return { tier: "lite", quality: "medium", reason: "few-cores" };
  }
  if (!f.webgl) return { tier: "lite", quality: "medium", reason: "no-webgl" };

  const modest =
    f.coarsePointer ||
    f.viewportWidth < 768 ||
    (f.deviceMemory !== undefined && f.deviceMemory <= 4) ||
    (f.hardwareConcurrency !== undefined && f.hardwareConcurrency > 0 && f.hardwareConcurrency <= 4);
  return { tier: "full", quality: modest ? "medium" : "high", reason: modest ? "capable-modest" : "capable" };
}

/** Is WebGL available? The probe context is released immediately so it never counts against the browser's context limit. */
export function probeWebgl(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = (canvas.getContext("webgl2") || canvas.getContext("webgl")) as WebGLRenderingContext | WebGL2RenderingContext | null;
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

interface NavigatorHints extends Navigator {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
}

export function detectMotionFacts(): MotionFacts {
  const nav = navigator as NavigatorHints;
  const mq = (q: string) => typeof window.matchMedia === "function" && window.matchMedia(q).matches;
  return {
    reducedMotion: mq("(prefers-reduced-motion: reduce)"),
    saveData: nav.connection?.saveData === true,
    deviceMemory: typeof nav.deviceMemory === "number" ? nav.deviceMemory : undefined,
    hardwareConcurrency: typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency > 0 ? nav.hardwareConcurrency : undefined,
    webgl: probeWebgl(),
    coarsePointer: mq("(pointer: coarse)"),
    viewportWidth: window.innerWidth,
  };
}

/* ------------------------------------------------------------------------------------------------------------------ */

export type GovernorVerdict = "ok" | "degrade" | "bail";

/**
 * Watches real frame times and tells the scene to retreat if the device cannot keep up.
 *
 * TIME-based on purpose (a device running at 1 fps must be judged in seconds, not after "N frames", or it would grind for a minute):
 *  - a gap > 2.5 s is not a slow frame, it is a pause (hidden tab, off-screen, debugger) → ignored and the clock restarts;
 *  - every counted frame is clamped to 1 s so one freak stall cannot dominate the average;
 *  - warm-up (shader compile, texture upload) = the first 20 frames OR the first 1.5 s, whichever comes first — not counted;
 *  - a decision needs >= 3 frames AND (>= 2.5 s of samples OR 45 frames);
 *  - average >= 30 ms (< ~33 fps)  → "degrade" ONCE (the scene drops particles and pixel ratio to 1);
 *  - after degrading, average >= 55 ms (< ~18 fps) → "bail" (the scene is torn down; the static logo stays).
 */
export const GOVERNOR = {
  pauseGapMs: 2500,
  clampMs: 1000,
  warmupFrames: 20,
  warmupMs: 1500,
  minFrames: 3,
  windowMs: 2500,
  windowFrames: 45,
  degradeAvgMs: 30,
  bailAvgMs: 55,
} as const;

export class FrameGovernor {
  private last: number | null = null;
  private warmElapsed = 0;
  private warmFrames = 0;
  private warmedUp = false;
  private sum = 0;
  private count = 0;
  private phase: "initial" | "degraded" | "settled" | "bailed" = "initial";

  /** Call once per rendered frame with a monotonic timestamp in ms (requestAnimationFrame's). */
  tick(now: number): GovernorVerdict {
    if (this.last === null) {
      this.last = now;
      return "ok";
    }
    const raw = now - this.last;
    this.last = now;
    if (raw > GOVERNOR.pauseGapMs) return "ok"; // a pause, not slowness
    const dt = Math.min(raw, GOVERNOR.clampMs);

    if (!this.warmedUp) {
      this.warmElapsed += dt;
      this.warmFrames += 1;
      if (this.warmFrames >= GOVERNOR.warmupFrames || this.warmElapsed >= GOVERNOR.warmupMs) this.warmedUp = true;
      return "ok";
    }
    if (this.phase === "settled" || this.phase === "bailed") return "ok"; // "bail" is reported exactly once; the owner tears the scene down

    this.sum += dt;
    this.count += 1;
    const enough = this.count >= GOVERNOR.minFrames && (this.sum >= GOVERNOR.windowMs || this.count >= GOVERNOR.windowFrames);
    if (!enough) return "ok";

    const avg = this.sum / this.count;
    this.sum = 0;
    this.count = 0;
    if (this.phase === "initial") {
      if (avg >= GOVERNOR.degradeAvgMs) {
        this.phase = "degraded";
        return "degrade";
      }
      this.phase = "settled";
      return "ok";
    }
    // phase === "degraded"
    if (avg >= GOVERNOR.bailAvgMs) {
      this.phase = "bailed";
      return "bail";
    }
    this.phase = "settled";
    return "ok";
  }

  /** Forget the previous clock (call when the scene resumes after being paused). */
  resume() {
    this.last = null;
  }

  get state() {
    return { phase: this.phase, warmedUp: this.warmedUp };
  }
}
