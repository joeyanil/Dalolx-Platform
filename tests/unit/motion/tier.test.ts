import { describe, expect, it } from "vitest";
import { decideMotionTier, FrameGovernor, GOVERNOR, type MotionFacts } from "@/lib/motion/tier";

const capable: MotionFacts = { reducedMotion: false, saveData: false, deviceMemory: 8, hardwareConcurrency: 8, webgl: true, coarsePointer: false, viewportWidth: 1440 };
const facts = (o: Partial<MotionFacts>): MotionFacts => ({ ...capable, ...o });

describe("decideMotionTier", () => {
  it("a capable desktop gets the full tier at HIGH quality", () => {
    expect(decideMotionTier(capable)).toMatchObject({ tier: "full", quality: "high" });
  });
  it("reduced motion wins over everything, even a perfect device", () => {
    expect(decideMotionTier(facts({ reducedMotion: true }))).toMatchObject({ tier: "none", reason: "reduced-motion" });
  });
  it.each([
    ["save-data", { saveData: true }],
    ["low-memory (2 GB)", { deviceMemory: 2 }],
    ["low-memory (1 GB)", { deviceMemory: 1 }],
    ["few-cores (2)", { hardwareConcurrency: 2 }],
    ["few-cores (1)", { hardwareConcurrency: 1 }],
    ["no-webgl", { webgl: false }],
  ])("%s -> lite (no WebGL scene)", (_n, o) => {
    expect(decideMotionTier(facts(o as Partial<MotionFacts>)).tier).toBe("lite");
  });
  it("reduced motion still beats save-data (accessibility is never downgraded to 'lite')", () => {
    expect(decideMotionTier(facts({ reducedMotion: true, saveData: true })).tier).toBe("none");
  });
  it.each([
    ["coarse pointer", { coarsePointer: true }],
    ["narrow viewport", { viewportWidth: 600 }],
    ["4 GB memory", { deviceMemory: 4 }],
    ["4 cores", { hardwareConcurrency: 4 }],
  ])("%s -> full but MEDIUM quality", (_n, o) => {
    expect(decideMotionTier(facts(o as Partial<MotionFacts>))).toMatchObject({ tier: "full", quality: "medium" });
  });
  it("boundaries: 3 cores / 3 GB is NOT lite; 2 cores / 2 GB IS", () => {
    expect(decideMotionTier(facts({ hardwareConcurrency: 3 })).tier).toBe("full");
    expect(decideMotionTier(facts({ deviceMemory: 3 })).tier).toBe("full");
    expect(decideMotionTier(facts({ hardwareConcurrency: 2 })).tier).toBe("lite");
  });
  it("browsers that hide memory/cores (Safari, Firefox) count as CAPABLE, not weak", () => {
    expect(decideMotionTier(facts({ deviceMemory: undefined, hardwareConcurrency: undefined }))).toMatchObject({ tier: "full", quality: "high" });
  });
  it("a reported 0 core count (some privacy modes) is treated as hidden, not as 'few cores'", () => {
    expect(decideMotionTier(facts({ hardwareConcurrency: 0 })).tier).toBe("full");
  });
});

/** Feed the governor a steady frame time for `ms` of wall-clock; returns every non-ok verdict in order. */
function run(g: FrameGovernor, frameMs: number, totalMs: number, start = 0) {
  const verdicts: string[] = [];
  let t = start;
  g.tick(t);
  while (t - start < totalMs) {
    t += frameMs;
    const v = g.tick(t);
    if (v !== "ok") verdicts.push(v);
  }
  return { verdicts, end: t };
}

describe("FrameGovernor (time-based)", () => {
  it("a healthy 60 fps device is never degraded or bailed", () => {
    expect(run(new FrameGovernor(), 16.7, 15_000).verdicts).toEqual([]);
  });
  it("30 ms/frame average degrades exactly ONCE (and does not bail at 33 fps)", () => {
    expect(run(new FrameGovernor(), 31, 20_000).verdicts).toEqual(["degrade"]);
  });
  it("29 ms/frame is under the threshold: no verdict", () => {
    expect(run(new FrameGovernor(), 29, 20_000).verdicts).toEqual([]);
  });
  it("a device stuck at ~18 fps (60 ms) degrades, then bails", () => {
    expect(run(new FrameGovernor(), 60, 30_000).verdicts).toEqual(["degrade", "bail"]);
  });
  it("a 1 fps device is judged in SECONDS, not after dozens of frames", () => {
    // each verdict is reported exactly once, in order
    expect(run(new FrameGovernor(), 1000, 40_000).verdicts).toEqual(["degrade", "bail"]);
  });
  it("1 fps device reaches 'bail' within 12 simulated seconds", () => {
    const g = new FrameGovernor();
    let t = 0;
    g.tick(t);
    let bailedAt = -1;
    for (let i = 0; i < 60 && bailedAt < 0; i++) {
      t += 1000;
      if (g.tick(t) === "bail") bailedAt = t;
    }
    expect(bailedAt).toBeGreaterThan(0);
    expect(bailedAt).toBeLessThanOrEqual(12_000);
  });
  it("...but slowness AFTER the warm-up window is NOT forgiven", () => {
    const g = new FrameGovernor();
    const v: string[] = [];
    let t = 0;
    g.tick(t);
    for (let i = 0; i < GOVERNOR.warmupFrames + 60; i++) { t += 45; const r = g.tick(t); if (r !== "ok") v.push(r); }
    expect(v).toContain("degrade");
  });
  it("a long gap (hidden tab / off-screen) is a PAUSE, never counted as slowness", () => {
    const g = new FrameGovernor();
    run(g, 16.7, 3000);
    expect(g.tick(3000 + 10_000)).toBe("ok");
    const after = run(g, 16.7, 10_000, 13_000);
    expect(after.verdicts).toEqual([]);
  });
  it("a pause DURING a measurement window does not poison it (mutation-sweep finding)", () => {
    // Warm-up done, then a half-filled window (21 of 45 frames), then the tab is hidden for 10 s, then healthy frames again.
    // If the 10 s gap were counted (even clamped to 1 s) the window average would be ~38 ms and a healthy device would be degraded.
    const g = new FrameGovernor();
    const v: string[] = [];
    let t = 0;
    g.tick(t);
    const frame = (dt: number) => { t += dt; const r = g.tick(t); if (r !== "ok") v.push(r); };
    for (let i = 0; i < GOVERNOR.warmupFrames + 1; i++) frame(16.7); // warm-up
    for (let i = 0; i < 10; i++) frame(16.7);
    frame(10_000); // hidden tab
    for (let i = 0; i < 60; i++) frame(16.7);
    expect(v).toEqual([]);
  });
  it("one freak stall inside a healthy run is clamped and does not trigger a verdict", () => {
    const g = new FrameGovernor();
    const v: string[] = [];
    let t = 0;
    g.tick(t);
    for (let i = 0; i < 300; i++) {
      t += i === 150 ? 900 : 16.7; // a single 0.9 s hitch
      const r = g.tick(t);
      if (r !== "ok") v.push(r);
    }
    expect(v).toEqual([]);
  });
  it("warm-up is ignored: a slow first 1.4 s (shader compile, texture upload) is forgiven", () => {
    const g = new FrameGovernor();
    const v: string[] = [];
    let t = 0;
    g.tick(t);
    // 11 frames x 125 ms = 1.375 s: still inside both warm-up limits (< 20 frames, < 1.5 s)
    for (let i = 0; i < 11; i++) { t += 125; const r = g.tick(t); if (r !== "ok") v.push(r); }
    for (let i = 0; i < 400; i++) { t += 16.7; const r = g.tick(t); if (r !== "ok") v.push(r); }
    expect(v).toEqual([]);
  });
  it("resume() forgets the previous clock so the time spent paused is not billed", () => {
    const g = new FrameGovernor();
    run(g, 16.7, 4000);
    g.resume();
    expect(g.tick(60_000)).toBe("ok");
    expect(run(g, 16.7, 5000, 60_000).verdicts).toEqual([]);
  });
});
