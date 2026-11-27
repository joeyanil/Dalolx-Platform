/**
 * Dalolx brand constants — the single source for anything that cannot read a CSS variable (WebGL uniforms, canvas,
 * three.js materials, emails, OG images). BRAND is the portal/dashboard palette; SITE is the public site and logo palette (ember, ink, ice). tests/unit/brand/brand-tokens.test.ts keeps them in agreement with tailwind.config.ts and globals.css.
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

/**
 * The public website's own palette: warm paper, near-black "ink" panels, white cards and ONE accent (ember). Taken from the
 * owner's reference screens, which all use a light neutral ground, a single saturated accent, and dark islands for emphasis.
 * The logo is the woven x: an ink stroke over an ember stroke (see components/brand/Logo.tsx).
 * Rule of use: ember is for the one thing to press or read first on a screen; amber and malachite only mean "careful" and "good".
 */
export const SITE = {
  paper: "#ECEAE5",
  card: "#F7F6F2",
  white: "#FFFFFF",
  ink: "#16161A",
  ink2: "#202024",
  inkDeep: "#0F0F12",
  text: "#16161A",
  text2: "#4F4F56",
  text3: "#5F5F66",
  border: "#D9D6CF",
  borderStrong: "#BDB9B0",
  ember: "#F26B45",
  emberHover: "#E85A32",
  emberText: "#B5360A",
  emberSoft: "#FFC4B0",
  amber: "#F5A623",
  malachite: "#176B40",
  rose: "#B02E1E",
  onInk: "#F6F4EF",
  onInk2: "#B9B7B0",
  onInk3: "#9A9892",
} as const;

export const BRAND_TAGLINE = "Build / Design / Develop / Deliver";

/** "#5CE3FC" -> [92, 227, 252] */
export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
