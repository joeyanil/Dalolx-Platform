import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { TONES } from "@/components/marketing/ScrollAtmosphere";

const lum = (rgb: number[]) => {
  const [r, g, b] = rgb.map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: number[], b: number[]) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi! + 0.05) / (lo! + 0.05); };
const triplet = (css: string, name: string) => css.match(new RegExp(`--pub-${name}: (\\d+) (\\d+) (\\d+);`))!.slice(1, 4).map(Number);
const css = readFileSync("src/app/globals.css", "utf8");

describe("scroll atmosphere", () => {
  it("keeps body and secondary text readable (AA) on every paper tone the page drifts through", () => {
    for (const [name, value] of Object.entries(TONES)) {
      const bg = value.split(" ").map(Number);
      for (const k of ["text", "text-2", "text-3", "accent-text", "error", "success"]) expect(ratio(triplet(css, k), bg), `${k} on ${name}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("starts from the same paper the stylesheet declares", () => {
    expect(triplet(css, "bg").join(" ")).toBe(TONES.paper);
  });
  it("every tone used in the markup exists", () => {
    const used = new Set<string>();
    for (const f of ["ServicesShowcase", "ProcessSection", "ProjectBento", "ServiceStatusCards", "TestimonialSection", "HomeFaq", "CtaSection"]) {
      for (const m of readFileSync(`src/components/marketing/${f}.tsx`, "utf8").matchAll(/data-tone="(\w+)"/g)) used.add(m[1]!);
    }
    for (const t of used) expect(Object.keys(TONES)).toContain(t);
    expect(used.size).toBeGreaterThan(2);
  });
});
