import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/public/content", () => ({
  getServices: vi.fn(async () => [
    { id: "1", slug: "web-development", status: "available" },
    { id: "2", slug: "vision-ai", status: "coming_soon" },
  ]),
  getPortfolio: vi.fn(async () => [{ id: "p1", slug: "acme-portal", updatedAt: "2026-01-02T00:00:00Z" }]),
  getPublishedLegalKeys: vi.fn(async () => new Set(["terms_of_service"])),
}));

import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { PRIVATE_ROUTE_PREFIXES, PUBLIC_STATIC_ROUTES } from "@/lib/site";

beforeEach(() => {
  process.env.NEXT_PUBLIC_APP_URL = "https://example.test";
});

describe("robots.txt", () => {
  it("disallows every authenticated / auth-flow / API prefix (blueprint Phase 9 tests)", () => {
    const rules = robots().rules;
    const rule = (Array.isArray(rules) ? rules[0] : rules)!;
    const disallow = ([] as string[]).concat(rule.disallow ?? []);
    for (const prefix of PRIVATE_ROUTE_PREFIXES) expect(disallow).toContain(prefix);
    expect(disallow).toEqual(expect.arrayContaining(["/dashboard", "/team", "/owner", "/api"]));
  });
  it("points at the sitemap", () => expect(robots().sitemap).toBe("https://example.test/sitemap.xml"));
});

describe("sitemap.xml", () => {
  it("includes public static routes, available services, portfolio and PUBLISHED legal docs only", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    for (const r of PUBLIC_STATIC_ROUTES) expect(urls).toContain(`https://example.test${r === "/" ? "/" : r}`);
    expect(urls).toContain("https://example.test/services/web-development");
    expect(urls).toContain("https://example.test/portfolio/acme-portal");
    expect(urls).toContain("https://example.test/legal/terms");
  });
  it("excludes coming-soon services and unpublished legal docs", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.includes("vision-ai"))).toBe(false);
    expect(urls.some((u) => u.endsWith("/legal/privacy"))).toBe(false);
  });
  it("never lists a private route", async () => {
    const urls = (await sitemap()).map((e) => new URL(e.url).pathname);
    for (const p of PRIVATE_ROUTE_PREFIXES) expect(urls.some((u) => u.startsWith(p))).toBe(false);
  });
});

describe("the home hero heading", () => {
  it("has exactly one h1, and it is plain readable text (no logo art standing in for words)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/components/marketing/HeroSection.tsx", "utf8");
    expect((src.match(/<h1[\s>]/g) ?? []).length).toBe(1);
    expect(src).toContain("We build the software your business");
    expect(src).not.toContain("<LogoWordmark");
  });
});
