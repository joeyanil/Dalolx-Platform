/**
 * One palette, four places: the logo kit's brand-tokens.json, src/lib/brand.ts (for WebGL/canvas/email), tailwind.config.ts (utility
 * classes) and globals.css (logo + public-site variables). If any of them drifts, the brand silently splits — so they are compared here.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import config from "../../../tailwind.config";
import { BRAND, BRAND_GRADIENT_STOPS, brandGradientAt, hexToRgb, hexToUnitRgb, BRAND_TAGLINE } from "@/lib/brand";

const kit = JSON.parse(readFileSync("public/brand/logo/brand-tokens.json", "utf8")) as { colors: Record<string, string> };
const css = readFileSync("src/app/globals.css", "utf8");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tw = (config.theme as any).extend.colors;
const triplet = (hex: string) => hexToRgb(hex).join(" ");

describe("brand palette agreement", () => {
  it("src/lib/brand.ts equals the logo kit's brand-tokens.json (the source of truth)", () => {
    expect(BRAND).toEqual({
      cyan: kit.colors.cyan, blue: kit.colors.blue, violet: kit.colors.violet, magenta: kit.colors.magenta,
      obsidian: kit.colors.dark, ice: kit.colors.white, black: kit.colors.black,
    });
  });
  it("tailwind's brand.* colours equal brand.ts", () => {
    expect(tw.brand).toEqual({ cyan: BRAND.cyan, blue: BRAND.blue, violet: BRAND.violet, magenta: BRAND.magenta, obsidian: BRAND.obsidian, ice: BRAND.ice });
  });
  it("the dark-theme action colour is brand cyan and the dark background is obsidian", () => {
    expect(tw.action.dark).toBe(BRAND.cyan);
    expect(tw.background.dark).toBe(BRAND.obsidian);
    expect(tw.text["primary-dark"]).toBe(BRAND.ice);
  });
  it("globals.css logo variables hold the brand gradient (dark surfaces) as RGB triplets", () => {
    const dark = css.slice(css.indexOf(".dark, .public-site {"));
    for (const [i, hex] of [BRAND.cyan, BRAND.cyan, BRAND.blue, BRAND.violet, BRAND.magenta].entries()) {
      expect(dark, `--logo-stop-${i + 1}`).toContain(`--logo-stop-${i + 1}: ${triplet(hex)}`);
    }
    expect(dark).toContain(`--logo-letter: ${triplet(BRAND.ice)}`);
  });
  it("the public site's accent/action/background variables are brand colours", () => {
    expect(css).toContain(`--pub-bg: ${triplet(BRAND.obsidian)}`);
    expect(css).toContain(`--pub-accent: ${triplet(BRAND.cyan)}`);
    expect(css).toContain(`--pub-action: ${triplet(BRAND.cyan)}`);
    expect(css).toContain(`--pub-text: ${triplet(BRAND.ice)}`);
  });
  it("the retired gold palette is gone from the whole source tree", () => {
    const hits = execSync(`grep -rniE "#(d4af37|c9a227|e6c200|b8860b|ffd700)" src tailwind.config.ts || true`, { encoding: "utf8" });
    expect(hits.trim()).toBe("");
  });
  it("the gradient stops match the kit's offsets and endpoints", () => {
    expect(BRAND_GRADIENT_STOPS.map((s) => s.offset)).toEqual([0, 22, 43, 65, 100]);
    expect(BRAND_GRADIENT_STOPS[0]!.color).toBe(BRAND.cyan);
    expect(BRAND_GRADIENT_STOPS.at(-1)!.color).toBe(BRAND.magenta);
  });
  it("the tagline is the founder's: Build / Design / Develop / Deliver", () => {
    expect(BRAND_TAGLINE).toBe("Build / Design / Develop / Deliver");
  });
});

describe("colour helpers", () => {
  it("hexToRgb / hexToUnitRgb", () => {
    expect(hexToRgb("#5CE3FC")).toEqual([92, 227, 252]);
    expect(hexToUnitRgb("#FFFFFF")).toEqual([1, 1, 1]);
    expect(hexToUnitRgb("#000000")).toEqual([0, 0, 0]);
  });
  it("brandGradientAt hits the stops exactly and clamps outside [0,1]", () => {
    expect(brandGradientAt(0)).toEqual(hexToUnitRgb(BRAND.cyan));
    expect(brandGradientAt(0.22)).toEqual(hexToUnitRgb(BRAND.cyan));
    expect(brandGradientAt(1)).toEqual(hexToUnitRgb(BRAND.magenta));
    expect(brandGradientAt(-5)).toEqual(brandGradientAt(0));
    expect(brandGradientAt(9)).toEqual(brandGradientAt(1));
  });
  it("brandGradientAt interpolates between stops (midpoint of blue->violet is neither)", () => {
    const mid = brandGradientAt(0.54);
    const blue = hexToUnitRgb(BRAND.blue);
    const violet = hexToUnitRgb(BRAND.violet);
    for (let i = 0; i < 3; i++) {
      expect(mid[i]).toBeGreaterThanOrEqual(Math.min(blue[i]!, violet[i]!) - 1e-9);
      expect(mid[i]).toBeLessThanOrEqual(Math.max(blue[i]!, violet[i]!) + 1e-9);
    }
    expect(mid).not.toEqual(blue);
    expect(mid).not.toEqual(violet);
  });
  it("the hero aurora shader is tinted with brand cyan + violet (not the old defaults)", () => {
    const src = readFileSync("src/components/marketing/source/SilkAurora.tsx", "utf8");
    expect(src).toContain(`DEFAULT_SHEEN = "${BRAND.cyan}"`);
    expect(src).toContain(`DEFAULT_ACCENT = "${BRAND.violet}"`);
  });
});
