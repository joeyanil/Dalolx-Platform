/**
 * Dalolx "Convergence X" brand constants — the single source for anything that cannot read a CSS variable (WebGL uniforms, canvas,
 * three.js materials, emails, OG images). Values come from the logo kit's brand-tokens.json; tests/unit/brand/brand-tokens.test.ts
 * keeps this file, tailwind.config.ts and globals.css in agreement.
 */
export const BRAND = {
  cyan: "#5CE3FC",
  blue: "#5A7BFF",
  violet: "#7B4DFF",
  magenta: "#EE48BB",
  obsidian: "#0B0E17",
  ice: "#F4F7FC",
  black: "#080A0F",
} as const;

/** The kit's gradient (user-space x 18 -> 82 across the mark): offset in percent, colour. */
export const BRAND_GRADIENT_STOPS = [
  { offset: 0, color: BRAND.cyan },
  { offset: 22, color: BRAND.cyan },
  { offset: 43, color: BRAND.blue },
  { offset: 65, color: BRAND.violet },
  { offset: 100, color: BRAND.magenta },
] as const;

export const BRAND_TAGLINE = "Build / Design / Develop / Deliver";

/** "#5CE3FC" -> [92, 227, 252] */
export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** "#5CE3FC" -> [0.36, 0.89, 0.99] (0..1, for shader uniforms / three.js colours). */
export function hexToUnitRgb(hex: string): [number, number, number] {
  return hexToRgb(hex).map((c) => c / 255) as [number, number, number];
}

/** Interpolated brand gradient colour at t in [0, 1] — used to tint 3D geometry and particles consistently with the SVG. */
export function brandGradientAt(t: number): [number, number, number] {
  const p = Math.min(1, Math.max(0, t)) * 100;
  for (let i = 1; i < BRAND_GRADIENT_STOPS.length; i++) {
    const a = BRAND_GRADIENT_STOPS[i - 1]!;
    const b = BRAND_GRADIENT_STOPS[i]!;
    if (p <= b.offset) {
      const k = b.offset === a.offset ? 0 : (p - a.offset) / (b.offset - a.offset);
      const ca = hexToUnitRgb(a.color);
      const cb = hexToUnitRgb(b.color);
      return [ca[0] + (cb[0] - ca[0]) * k, ca[1] + (cb[1] - ca[1]) * k, ca[2] + (cb[2] - ca[2]) * k];
    }
  }
  return hexToUnitRgb(BRAND_GRADIENT_STOPS[BRAND_GRADIENT_STOPS.length - 1]!.color);
}
