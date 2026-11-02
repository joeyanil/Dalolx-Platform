import { describe, expect, it } from "vitest";
import { getClientIp } from "@/server/rate-limit/client-ip";

function requestWithHeaders(headers: Record<string, string>): Request {
  return new Request("https://example.com/api/test", { headers });
}

describe("getClientIp", () => {
  it("prefers cf-connecting-ip when present", () => {
    const req = requestWithHeaders({ "cf-connecting-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" });
    expect(getClientIp(req)).toBe("1.1.1.1");
  });

  it("falls back to the first entry of x-forwarded-for when cf-connecting-ip is absent", () => {
    const req = requestWithHeaders({ "x-forwarded-for": "3.3.3.3, 4.4.4.4, 5.5.5.5" });
    expect(getClientIp(req)).toBe("3.3.3.3");
  });

  it("trims whitespace around the first x-forwarded-for entry", () => {
    const req = requestWithHeaders({ "x-forwarded-for": "  6.6.6.6 , 7.7.7.7" });
    expect(getClientIp(req)).toBe("6.6.6.6");
  });

  it("returns null (never throws) when neither header is present", () => {
    const req = requestWithHeaders({});
    expect(getClientIp(req)).toBeNull();
  });
});

describe("getClientIp — only literal IP addresses are ever returned (Phase 10, F-7)", () => {
  // security_events.ip is `inet`; a non-IP value makes the audit/rate-limit INSERT fail silently.
  const bad = ["x", "not-an-ip", "1.2.3", "1.2.3.4.5", "256.1.1.1", "01.2.3.4", "1.2.3.4; drop table", "<script>", "::g", ":::", "1.2.3.4:80", "a".repeat(60)];
  it.each(bad)("rejects %j from x-forwarded-for → null", (v) => {
    expect(getClientIp(requestWithHeaders({ "x-forwarded-for": v }))).toBeNull();
  });
  it("a garbage cf-connecting-ip falls through to a valid x-forwarded-for, never returned itself", () => {
    expect(getClientIp(requestWithHeaders({ "cf-connecting-ip": "garbage", "x-forwarded-for": "9.9.9.9" }))).toBe("9.9.9.9");
  });
  it("accepts IPv4 and IPv6 forms", () => {
    for (const ok of ["203.0.113.9", "0.0.0.0", "255.255.255.255", "2001:db8::1", "::1", "::ffff:192.0.2.1", "fe80::1"]) {
      expect(getClientIp(requestWithHeaders({ "cf-connecting-ip": ok }))).toBe(ok);
    }
  });
});
