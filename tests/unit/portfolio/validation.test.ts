import { describe, expect, it } from "vitest";
import {
  addMediaSchema, createPortfolioSchema, portfolioSlug, suggestSlug, updateMediaSchema, updatePortfolioSchema,
} from "@/validation/portfolio";

const base = { title: "Acme customer portal", slug: "acme-portal" };

describe("portfolioSlug", () => {
  it("accepts kebab-case 3–80 characters", () => {
    for (const s of ["abc", "acme-portal", "a1-b2-c3", "x".repeat(80)]) expect(portfolioSlug.safeParse(s).success, s).toBe(true);
  });
  it("refuses spaces, capitals, underscores, double/edge hyphens, slashes, dots and wrong lengths", () => {
    for (const s of ["ab", "x".repeat(81), "Acme", "acme portal", "acme_portal", "-acme", "acme-", "acme--portal", "a/b/c", "../etc", "acme.portal", "<script>"]) {
      expect(portfolioSlug.safeParse(s).success, s).toBe(false);
    }
  });
});

describe("suggestSlug", () => {
  it("turns a title into a valid slug", () => {
    expect(suggestSlug("Acme Customer Portal!")).toBe("acme-customer-portal");
    expect(suggestSlug("  Café — Résumé  ")).toBe("cafe-resume");
    expect(portfolioSlug.safeParse(suggestSlug("Acme Customer Portal!")).success).toBe(true);
  });
  it("never ends in a hyphen even when truncated, and is empty for unusable titles", () => {
    expect(suggestSlug(`${"a".repeat(79)} bbb`).endsWith("-")).toBe(false);
    expect(suggestSlug("!!!")).toBe("");
  });
});

describe("createPortfolioSchema", () => {
  it("defaults to private and trims text", () => {
    const r = createPortfolioSchema.parse({ ...base, title: "  Acme customer portal  ", summary: "  hi  " });
    expect(r.visibility).toBe("private");
    expect(r.title).toBe("Acme customer portal");
    expect(r.summary).toBe("hi");
    expect(r.description).toBeNull();
    expect(r.sourceProjectId).toBeNull();
  });
  it("enforces the length limits (title 3–120, summary ≤ 300, description ≤ 6000)", () => {
    expect(createPortfolioSchema.safeParse({ ...base, title: "ab" }).success).toBe(false);
    expect(createPortfolioSchema.safeParse({ ...base, title: "x".repeat(121) }).success).toBe(false);
    expect(createPortfolioSchema.safeParse({ ...base, summary: "x".repeat(301) }).success).toBe(false);
    expect(createPortfolioSchema.safeParse({ ...base, summary: "x".repeat(300) }).success).toBe(true);
    expect(createPortfolioSchema.safeParse({ ...base, description: "x".repeat(6001) }).success).toBe(false);
    expect(createPortfolioSchema.safeParse({ ...base, description: "x".repeat(6000) }).success).toBe(true);
  });
  it("keeps HTML as plain text (it is escaped on render, never interpreted)", () => {
    const r = createPortfolioSchema.parse({ ...base, description: "<img src=x onerror=alert(1)>" });
    expect(r.description).toBe("<img src=x onerror=alert(1)>");
  });
  it("rejects a non-uuid source project and an unknown visibility", () => {
    expect(createPortfolioSchema.safeParse({ ...base, sourceProjectId: "nope" }).success).toBe(false);
    expect(createPortfolioSchema.safeParse({ ...base, visibility: "everyone" }).success).toBe(false);
  });
});

describe("updatePortfolioSchema", () => {
  it("accepts any single field but refuses an empty update or one that only carries confirmedReal", () => {
    expect(updatePortfolioSchema.safeParse({ title: "New title" }).success).toBe(true);
    expect(updatePortfolioSchema.safeParse({}).success).toBe(false);
    expect(updatePortfolioSchema.safeParse({ confirmedReal: true }).success).toBe(false);
  });
});

describe("media schemas", () => {
  const FILE = "11111111-1111-1111-1111-111111111111";
  it("alt text is required, trimmed, 1–160", () => {
    expect(addMediaSchema.safeParse({ fileId: FILE, altText: "A dashboard" }).success).toBe(true);
    for (const altText of ["", "   ", "x".repeat(161)]) expect(addMediaSchema.safeParse({ fileId: FILE, altText }).success).toBe(false);
    expect(addMediaSchema.safeParse({ fileId: "nope", altText: "ok" }).success).toBe(false);
    expect(addMediaSchema.safeParse({ fileId: FILE }).success).toBe(false);
  });
  it("an update is either a direction or alt text, never both or anything else", () => {
    expect(updateMediaSchema.safeParse({ direction: "up" }).success).toBe(true);
    expect(updateMediaSchema.safeParse({ altText: "New" }).success).toBe(true);
    expect(updateMediaSchema.safeParse({ direction: "left" }).success).toBe(false);
    expect(updateMediaSchema.safeParse({ direction: "up", altText: "x" }).success).toBe(false);
    expect(updateMediaSchema.safeParse({}).success).toBe(false);
  });
});
