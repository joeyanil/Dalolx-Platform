/** Accessibility by NUMBERS (WCAG 2.2 AA): text >= 4.5:1, UI components >= 3:1. Reads the real tokens, so a colour edit that breaks contrast fails here. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import config from "../../../tailwind.config";

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: string, b: string) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi! + 0.05) / (lo! + 0.05); };
const rgbToHex = (t: string) => "#" + t.trim().split(/\s+/).map((n) => Number(n).toString(16).padStart(2, "0")).join("");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const c = (config.theme as any).extend.colors;

describe("dashboard tokens (tailwind.config.ts)", () => {
  const themes = {
    light: { bg: c.background.DEFAULT, surface: c.surface.DEFAULT, t1: c.text.primary, t2: c.text.secondary, t3: c.text.tertiary, accentText: c["accent-text"].DEFAULT, accent: c.accent.DEFAULT, action: c.action.DEFAULT, onAction: c.background.DEFAULT, success: c.success.DEFAULT, warning: c.warning.DEFAULT, error: c.error.DEFAULT, info: c.info.DEFAULT },
    dark: { bg: c.background.dark, surface: c.surface.dark, t1: c.text["primary-dark"], t2: c.text["secondary-dark"], t3: c.text["tertiary-dark"], accentText: c["accent-text"].dark, accent: c.accent.dark, action: c.action.dark, onAction: c.action.DEFAULT, success: c.success.dark, warning: c.warning.dark, error: c.error.dark, info: c.info.dark },
  } as const;
  for (const [name, t] of Object.entries(themes)) {
    describe(name, () => {
      for (const surface of ["bg", "surface"] as const) {
        it.each(["t1", "t2", "t3", "accentText", "success", "warning", "error", "info"] as const)(`${name}: %s text on ${surface} >= 4.5:1`, (k) => expect(ratio(t[k], t[surface])).toBeGreaterThanOrEqual(4.5));
        it(`${name}: accent (focus ring / icons) on ${surface} >= 3:1`, () => expect(ratio(t.accent, t[surface])).toBeGreaterThanOrEqual(3));
      }
      it(`${name}: button label on the primary action colour >= 4.5:1`, () => expect(ratio(t.onAction, t.action)).toBeGreaterThanOrEqual(4.5));
    });
  }
  it("dark raised/elevated surfaces still carry secondary and tertiary text at AA", () => {
    for (const s of [c.surface["dark-raised"], c.surface["dark-elevated"]]) {
      expect(ratio(c.text["secondary-dark"], s)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(c.text["tertiary-dark"], s)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("the global dark override for text-text-tertiary uses exactly the dark tertiary token", () => {
    expect(readFileSync("src/app/globals.css", "utf8")).toContain(`.dark .text-text-tertiary { color: ${c.text["tertiary-dark"]}; }`);
  });
});

describe("public-site tokens (--pub-*) — light paper", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  const m = css.match(/\.public-site \{[^}]*--pub-bg[^}]*\}/)!;
  const t = Object.fromEntries([...m[0].matchAll(/--pub-([\w-]+):\s*([\d ]+);/g)].map((x) => [x[1]!, rgbToHex(x[2]!)]));
  it.each(["text", "text-2", "text-3", "accent-text", "error", "success"])("%s on bg and surface >= 4.5:1", (k) => {
    expect(ratio(t[k]!, t.bg!)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t[k]!, t.surface!)).toBeGreaterThanOrEqual(4.5);
  });
  it("button label on action >= 4.5:1, accent on bg >= 3:1", () => {
    expect(ratio(t["on-action"]!, t.action!)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(t.accent!, t.bg!)).toBeGreaterThanOrEqual(3);
  });
});
