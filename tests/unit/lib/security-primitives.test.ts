import { describe, it, expect } from "vitest";
import { toSafeApiError } from "@/lib/safe-api-error";
import { validateRedirectTarget } from "@/lib/validate-redirect";
import { isSameOrigin } from "@/lib/validate-origin";

describe("toSafeApiError", () => {
  it("never leaks the raw error message when no pattern matches", () => {
    const result = toSafeApiError(new Error("relation \"payments\" does not exist, schema=public"));
    expect(result.status).toBe(500);
    expect(result.error).not.toContain("relation");
    expect(result.error).not.toContain("schema");
  });

  it("maps a matched pattern to its declared status and safe message", () => {
    const result = toSafeApiError(new Error("payment xyz not found"), [
      { test: /not found/, status: 404, message: "payment not found" },
    ]);
    expect(result).toEqual({ error: "payment not found", status: 404 });
  });
});

describe("validateRedirectTarget", () => {
  it("accepts a same-origin relative path", () => {
    expect(validateRedirectTarget("/dashboard/projects")).toBe("/dashboard/projects");
  });
  it("rejects an absolute external URL", () => {
    expect(validateRedirectTarget("https://evil.example/phish")).toBe("/");
  });
  it("rejects a protocol-relative URL", () => {
    expect(validateRedirectTarget("//evil.example")).toBe("/");
  });
  it("rejects a backslash trick", () => {
    expect(validateRedirectTarget("/\\evil.example")).toBe("/");
  });
  it("falls back on empty input", () => {
    expect(validateRedirectTarget(null)).toBe("/");
    expect(validateRedirectTarget("")).toBe("/");
  });
});

describe("isSameOrigin", () => {
  const expected = "https://dalolx.example";
  it("accepts a matching Origin header", () => {
    const req = new Request("https://dalolx.example/api/x", { headers: { origin: expected } });
    expect(isSameOrigin(req, expected)).toBe(true);
  });
  it("rejects a mismatched Origin header", () => {
    const req = new Request("https://dalolx.example/api/x", { headers: { origin: "https://evil.example" } });
    expect(isSameOrigin(req, expected)).toBe(false);
  });
  it("falls back to Referer when Origin is absent", () => {
    const req = new Request("https://dalolx.example/api/x", { headers: { referer: expected + "/dashboard" } });
    expect(isSameOrigin(req, expected)).toBe(true);
  });
  it("rejects when neither header is present", () => {
    const req = new Request("https://dalolx.example/api/x");
    expect(isSameOrigin(req, expected)).toBe(false);
  });
});

describe("validateRedirectTarget — parser-differential bypasses (Phase 10, F-12)", () => {
  // Each of these is a string a naive `startsWith("/") && !startsWith("//")` accepts but a browser
  // resolves to another origin. WHATWG URL parsing strips tab/CR/LF and treats `\` as `/`.
  it.each([
    ["backslash", "/\\evil.example"],
    ["tab inside the double slash", "/\t/evil.example"],
    ["newline inside the double slash", "/\n/evil.example"],
    ["carriage return", "/\r/evil.example"],
    ["leading tab then //", "\t//evil.example"],
    ["backslash then slash", "/\\/evil.example"],
    ["scheme with whitespace", "javascript:alert(1)"],
    ["encoded scheme-relative is NOT decoded, stays a harmless local path", null],
  ])("rejects %s", (_n, v) => {
    if (v === null) { expect(validateRedirectTarget("/%5Cevil.example")).toBe("/%5Cevil.example"); return; }
    expect(validateRedirectTarget(v as string, "/safe")).toBe("/safe");
  });
});
