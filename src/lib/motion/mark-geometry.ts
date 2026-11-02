import { MARK_ARMS } from "@/components/brand/brand-paths";

/**
 * Geometry of the Dalolx mark's four arms, derived from the kit's EXACT SVG paths (brand-paths.ts) — never redrawn (kit rule 2).
 * Both animation layers read this: the SVG intro (Anime.js) uses `outward`; the 3D scene (three.js) extrudes `polygon`.
 *
 * Kit space is 0..100 with y pointing DOWN and the mark centred on (50,50). 3D space is centred on the origin with y UP, and scaled so
 * the mark (64 kit units wide) is about 3.2 world units wide.
 */
export type Vec2 = readonly [number, number];

export interface ArmGeometry {
  /** Closed polygon in 3D-plane coordinates (centred, y-up, scaled). No repeated closing point. */
  polygon: Vec2[];
  centroid: Vec2;
  /** Unit vector from the mark's centre toward this arm, in the SAME y-up space as `polygon`. */
  outward: Vec2;
  area: number;
}

export const MARK_CENTER: Vec2 = [50, 50];
export const MARK_KIT_WIDTH = 64; // 18..82
export const MARK_WORLD_WIDTH = 3.2;
export const MARK_SCALE = MARK_WORLD_WIDTH / MARK_KIT_WIDTH;

/**
 * Parse ONE kit arm path. Only ABSOLUTE M, H, V, L and Z are understood; anything else (relative commands, curves, arcs) THROWS, so
 * a revised kit that introduces new commands fails loudly in a test instead of silently producing wrong geometry.
 */
export function parseArmPath(d: string): Vec2[] {
  const pts: Vec2[] = [];
  let x = 0;
  let y = 0;
  let started = false;
  const re = /([A-Za-z])([^A-Za-z]*)/g;
  const consumed = d.replace(/\s+/g, " ").trim();
  let m: RegExpExecArray | null;
  let matched = "";
  while ((m = re.exec(consumed)) !== null) {
    matched += m[0];
    const cmd = m[1]!;
    const nums = m[2]!.split(/[\s,]+/).filter(Boolean).map(Number);
    if (nums.some((n) => !Number.isFinite(n))) throw new Error(`mark path: bad number in "${m[0]}"`);
    switch (cmd) {
      case "M":
        if (nums.length !== 2 || started) throw new Error(`mark path: unsupported M usage in "${d}"`);
        [x, y] = nums as [number, number];
        started = true;
        pts.push([x, y]);
        break;
      case "H":
        if (nums.length !== 1 || !started) throw new Error(`mark path: bad H in "${d}"`);
        x = nums[0]!;
        pts.push([x, y]);
        break;
      case "V":
        if (nums.length !== 1 || !started) throw new Error(`mark path: bad V in "${d}"`);
        y = nums[0]!;
        pts.push([x, y]);
        break;
      case "L":
        if (nums.length !== 2 || !started) throw new Error(`mark path: bad L in "${d}"`);
        [x, y] = nums as [number, number];
        pts.push([x, y]);
        break;
      case "Z":
        if (nums.length !== 0) throw new Error(`mark path: Z takes no arguments in "${d}"`);
        break;
      default:
        throw new Error(`mark path: unsupported command "${cmd}" (only absolute M H V L Z are allowed)`);
    }
  }
  // Every character must belong to a command: leading/trailing junk would otherwise be skipped silently.
  if (matched.replace(/\s/g, "") !== consumed.replace(/\s/g, "")) throw new Error(`mark path: unparsed content in "${d}"`);
  if (pts.length < 3) throw new Error(`mark path: fewer than 3 points in "${d}"`);
  return pts;
}

function polygonArea(p: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i]!;
    const [x2, y2] = p[(i + 1) % p.length]!;
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

function polygonCentroid(p: Vec2[]): Vec2 {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i]!;
    const [x2, y2] = p[(i + 1) % p.length]!;
    const cross = x1 * y2 - x2 * y1;
    a += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  a /= 2;
  return [cx / (6 * a), cy / (6 * a)];
}

/** kit (y-down, 0..100) -> 3D plane (y-up, centred, scaled) */
export function kitToWorld([x, y]: Vec2): Vec2 {
  return [(x - MARK_CENTER[0]) * MARK_SCALE, -(y - MARK_CENTER[1]) * MARK_SCALE];
}

export function buildArms(paths: readonly string[] = MARK_ARMS): ArmGeometry[] {
  return paths.map((d) => {
    const polygon = parseArmPath(d).map(kitToWorld);
    const centroid = polygonCentroid(polygon);
    const len = Math.hypot(centroid[0], centroid[1]) || 1;
    return { polygon, centroid, outward: [centroid[0] / len, centroid[1] / len] as Vec2, area: polygonArea(polygon) };
  });
}

/** Cached for the app's single mark. */
export const ARMS: ArmGeometry[] = buildArms();
