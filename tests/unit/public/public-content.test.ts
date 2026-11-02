import { describe, expect, it } from "vitest";
import {
  findLegalDoc, isSecurityService, isServiceStatus, LEGAL_DOCS, metaDescription, sanitizeBrief, SERVICE_STATUS_META, toParagraphs,
} from "@/lib/public-content";

describe("service status", () => {
  it("has a distinct human label for every DB enum value", () => {
    const labels = Object.values(SERVICE_STATUS_META).map((m) => m.label);
    expect(new Set(labels).size).toBe(3);
    expect(isServiceStatus("available")).toBe(true);
    expect(isServiceStatus("company_capability")).toBe(true);
    expect(isServiceStatus("coming_soon")).toBe(true);
  });
  it("rejects 'active' — the value the old home page wrongly filtered on", () => {
    expect(isServiceStatus("active")).toBe(false);
  });
});

describe("isSecurityService (authorised-engagement framing, 10_PUBLIC_SITE §5)", () => {
  it.each([
    [{ name: "Cybersecurity Assessment" }, true],
    [{ name: "Penetration Testing" }, true],
    [{ slug: "pentest-web" }, true],
    [{ name: "Web App", categoryName: "Security & Compliance" }, true],
    [{ name: "Web Development", categoryName: "Engineering" }, false],
    [{}, false],
  ])("%j -> %s", (input, expected) => expect(isSecurityService(input)).toBe(expected));
});

describe("legal documents", () => {
  it("covers the ten Master Spec §21 documents with unique slugs and keys", () => {
    expect(LEGAL_DOCS).toHaveLength(10);
    expect(new Set(LEGAL_DOCS.map((d) => d.slug)).size).toBe(10);
    expect(new Set(LEGAL_DOCS.map((d) => d.key)).size).toBe(10);
  });
  it("keeps the two keys the old /legal page already used", () => {
    expect(findLegalDoc("terms")?.key).toBe("terms_of_service");
    expect(findLegalDoc("privacy")?.key).toBe("privacy_policy");
  });
  it("returns undefined for an unknown slug", () => expect(findLegalDoc("nope")).toBeUndefined());
});

describe("metaDescription", () => {
  it("falls back when empty", () => expect(metaDescription("  ", "fallback")).toBe("fallback"));
  it("keeps short text as-is with whitespace collapsed", () => expect(metaDescription("a  b\n c", "x")).toBe("a b c"));
  it("truncates on a word boundary under the limit", () => {
    const out = metaDescription("word ".repeat(60), "x", 100);
    expect(out.length).toBeLessThanOrEqual(100);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toMatch(/wor…$/);
  });
});

describe("toParagraphs / sanitizeBrief", () => {
  it("splits on blank lines and drops empties", () => expect(toParagraphs("a\n\n\nb\n\n  \nc")).toEqual(["a", "b", "c"]));
  it("handles null", () => expect(toParagraphs(null)).toEqual([]));
  it("strips control characters and caps length", () => {
    expect(sanitizeBrief("hi\u0000 there\u0007")).toBe("hi there");
    expect(sanitizeBrief("x".repeat(900))).toHaveLength(600);
    expect(sanitizeBrief(undefined)).toBe("");
  });
  it("leaves markup as inert text (it is only ever rendered as a text node / textarea value)", () => {
    expect(sanitizeBrief("<script>alert(1)</script>")).toBe("<script>alert(1)</script>");
  });
});

import { getContactEmails } from "@/lib/site";
describe("contact emails", () => {
  it("uses the founder-supplied primary address and reserves an empty secondary slot", () => {
    expect(getContactEmails()).toEqual(["dve.lumora@gmail.com"]);
  });
});
