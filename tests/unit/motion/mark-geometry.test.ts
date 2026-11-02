import { describe, expect, it } from "vitest";
import { MARK_ARMS } from "@/components/brand/brand-paths";
import { ARMS, MARK_SCALE, MARK_WORLD_WIDTH, buildArms, parseArmPath } from "@/lib/motion/mark-geometry";

describe("mark geometry (parsed from the kit's exact paths)", () => {
  it("there are four arms with five points each", () => {
    expect(ARMS).toHaveLength(4);
    for (const a of ARMS) expect(a.polygon).toHaveLength(5);
  });
  it("all four arms have the same area (the mark is balanced)", () => {
    for (const a of ARMS) expect(a.area).toBeCloseTo(ARMS[0]!.area, 9);
  });
  it("the whole mark is ~3.2 world units wide and centred on the origin", () => {
    const xs = ARMS.flatMap((a) => a.polygon.map((p) => p[0]));
    const ys = ARMS.flatMap((a) => a.polygon.map((p) => p[1]));
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(MARK_WORLD_WIDTH, 9);
    expect((Math.max(...xs) + Math.min(...xs)) / 2).toBeCloseTo(0, 9);
    expect((Math.max(...ys) + Math.min(...ys)) / 2).toBeCloseTo(0, 9);
    expect(MARK_SCALE).toBeCloseTo(0.05, 12);
  });
  it("y is flipped: the arm drawn at the TOP of the kit is at +y in 3D", () => {
    // MARK_ARMS[0] starts at kit y=12 (top). After the flip its centroid must be above the centre.
    expect(ARMS[0]!.centroid[1]).toBeGreaterThan(0);
    expect(ARMS[2]!.centroid[1]).toBeLessThan(0);
  });
  it("mirror symmetry: arms 0/1 mirror in x, arms 0/2 mirror in y", () => {
    const [a0, a1, a2] = [ARMS[0]!, ARMS[1]!, ARMS[2]!];
    expect(a1.centroid[0]).toBeCloseTo(-a0.centroid[0], 9);
    expect(a1.centroid[1]).toBeCloseTo(a0.centroid[1], 9);
    expect(a2.centroid[0]).toBeCloseTo(a0.centroid[0], 9);
    expect(a2.centroid[1]).toBeCloseTo(-a0.centroid[1], 9);
  });
  it("`outward` is a unit vector pointing from the centre to the arm, one per quadrant", () => {
    const quadrants = new Set<string>();
    for (const a of ARMS) {
      expect(Math.hypot(a.outward[0], a.outward[1])).toBeCloseTo(1, 9);
      expect(a.outward[0] * a.centroid[0] + a.outward[1] * a.centroid[1]).toBeGreaterThan(0);
      quadrants.add(`${Math.sign(a.outward[0])},${Math.sign(a.outward[1])}`);
    }
    expect(quadrants.size).toBe(4);
  });
});

describe("parseArmPath is strict", () => {
  it("parses the kit's own paths", () => {
    expect(parseArmPath(MARK_ARMS[0])).toEqual([[18, 12], [35, 12], [49, 28], [49, 43], [42, 43]]);
  });
  it.each([
    ["relative command", "M 0,0 h 10 v 10 Z"],
    ["curve", "M 0,0 C 1,1 2,2 3,3 Z"],
    ["arc", "M 0,0 A 5 5 0 0 1 10 10 Z"],
    ["smooth quad", "M 0,0 Q 5,5 10,0 Z"],
    ["lowercase l", "M 0,0 H 10 l 5,5 Z"],
  ])("THROWS on %s (a revised kit must fail loudly, not draw wrong 3D)", (_n, d) => {
    expect(() => parseArmPath(d)).toThrow(/unsupported command/);
  });
  it("throws on junk before the first command or a non-numeric coordinate", () => {
    expect(() => parseArmPath("garbage M 0,0 H 1 V 1 Z")).toThrow();
    expect(() => parseArmPath("M 0,x H 1 V 1 Z")).toThrow();
  });
  it("throws when there are fewer than three points", () => {
    expect(() => parseArmPath("M 0,0 H 5 Z")).toThrow(/fewer than 3/);
  });
  it("buildArms is pure: feeding a different path list gives different geometry", () => {
    const tri = buildArms(["M 50,50 H 60 V 60 Z"]);
    expect(tri[0]!.polygon).toHaveLength(3);
  });
});
