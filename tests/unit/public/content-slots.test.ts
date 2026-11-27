import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { FOUNDERS } from "@/content/founders";
import { PORTFOLIO_IMAGES, getPortfolioImage } from "@/content/portfolio-images";

const pub = (p: string) => resolve(__dirname, "../../../public", p.replace(/^\//, ""));

describe("founders content slot", () => {
  it("lists exactly the two founders", () => {
    expect(FOUNDERS.map((f) => f.name)).toEqual(["J·A", "A·G"]);
  });
  it("gives both founders the same level of detail, so neither looks subordinate", () => {
    const shape = (f: (typeof FOUNDERS)[number]) => [Boolean(f.title), Boolean(f.department), Boolean(f.icon), Boolean(f.bio), Boolean(f.photo)].join();
    expect(new Set(FOUNDERS.map(shape)).size).toBe(1);
  });
  it("lists the same number of responsibility tags for each founder", () => {
    const counts = FOUNDERS.map((f) => f.leads?.length ?? 0);
    expect(counts[0]).toBeGreaterThan(0);
    expect(new Set(counts).size).toBe(1);
  });
  it("every listed founder is complete and any photo file really exists", () => {
    for (const f of FOUNDERS) {
      expect(f.name.trim()).not.toBe("");
      expect(f.title.trim()).not.toBe("");
      if (f.photo) expect(existsSync(pub(f.photo)), `${f.photo} missing in /public`).toBe(true);
    }
  });
  it("names are unique (no duplicated card)", () => {
    expect(new Set(FOUNDERS.map((f) => f.name)).size).toBe(FOUNDERS.length);
  });
});

describe("portfolio image slot", () => {
  it("every registered image file really exists and has alt text", () => {
    for (const [slug, img] of Object.entries(PORTFOLIO_IMAGES)) {
      expect(existsSync(pub(img.src)), `${slug}: ${img.src} missing in /public`).toBe(true);
      expect(img.alt.trim().length, `${slug}: alt text required`).toBeGreaterThan(5);
    }
  });
  it("unknown slugs (and prototype keys) fall back to the monogram tile", () => {
    expect(getPortfolioImage("nope")).toBeUndefined();
    expect(getPortfolioImage("constructor")).toBeUndefined();
  });
});
