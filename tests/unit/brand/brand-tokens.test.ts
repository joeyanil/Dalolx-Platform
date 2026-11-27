/**
 * One palette, four places: the logo kit's brand-tokens.json, src/lib/brand.ts (for WebGL/canvas/email), tailwind.config.ts (utility
 * classes) and globals.css (logo + public-site variables). If any of them drifts, the brand silently splits — so they are compared here.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import config from "../../../tailwind.config";
import { BRAND, SITE, hexToRgb, BRAND_TAGLINE } from "@/lib/brand";

const kit = JSON.parse(readFileSync("public/brand/logo/brand-tokens.json", "utf8")) as { colors: Record<string, string> };
const css = readFileSync("src/app/globals.css", "utf8");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const tw = (config.theme as any).extend.colors;
const triplet = (hex: string) => hexToRgb(hex).join(" ");

describe("brand palette agreement", () => {
  it("the logo kit tokens equal SITE (ember, ink, ice)", () => {
    expect(kit.colors.ember).toBe(SITE.ember);
    expect(kit.colors.ink).toBe(SITE.ink);
    expect(kit.colors.ice).toBe(SITE.onInk);
  });
  it("tailwind's brand.* colours equal brand.ts", () => {
    expect(tw.brand).toEqual({ cyan: BRAND.cyan, blue: BRAND.blue, violet: BRAND.violet, magenta: BRAND.magenta, obsidian: BRAND.obsidian, ice: BRAND.ice });
  });
  it("the dark-theme action colour is brand cyan and the dark background is obsidian", () => {
    expect(tw.action.dark).toBe(BRAND.cyan);
    expect(tw.background.dark).toBe(BRAND.obsidian);
    expect(tw.text["primary-dark"]).toBe(BRAND.ice);
  });
  it("the public site's accent, action and background variables are the site palette (SITE)", () => {
    expect(css).toContain(`--pub-bg: ${triplet(SITE.paper)}`);
    expect(css).toContain(`--pub-accent: ${triplet(SITE.emberText)}`);
    expect(css).toContain(`--pub-action: ${triplet(SITE.ember)}`);
    expect(css).toContain(`--pub-text: ${triplet(SITE.text)}`);
  });
  it("the retired gold palette is gone from the whole source tree", () => {
    const hits = execSync(`grep -rniE "#(d4af37|c9a227|e6c200|b8860b|ffd700)" src tailwind.config.ts || true`, { encoding: "utf8" });
    expect(hits.trim()).toBe("");
  });
  it("the tagline is the founder's: Build / Design / Develop / Deliver", () => {
    expect(BRAND_TAGLINE).toBe("Build / Design / Develop / Deliver");
  });
});

describe("colour helpers", () => {
  it("hexToRgb", () => {
    expect(hexToRgb("#5CE3FC")).toEqual([92, 227, 252]);
  });
});
