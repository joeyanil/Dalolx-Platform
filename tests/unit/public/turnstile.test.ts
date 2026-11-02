import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const inserts: string[] = [];
vi.mock("@/server/supabase/admin-client", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      insert: () => {
        inserts.push(table);
        return { select: () => ({ single: async () => ({ data: { id: `${table}-id` }, error: null }) }) };
      },
    }),
  }),
}));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: vi.fn(async () => {}) }));
vi.mock("@/server/notifications/domain-events", () => ({ notifyProjectSubmitted: vi.fn(async () => {}) }));
vi.mock("@/server/rate-limit/limiter", () => ({ checkRateLimit: vi.fn(async () => ({ allowed: true, limit: 5, count: 1 })) }));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/projects/route";
import { verifyTurnstile } from "@/server/security/turnstile";

const valid = {
  organizationName: "Acme", contactName: "Ada", contactEmail: "ada@acme.test", title: "Portal",
  description: "A customer portal for our clinics.", commercialModel: "custom_quote", deliveryModel: "hybrid",
};
const req = (body: unknown) =>
  new NextRequest("http://localhost/api/projects", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9" }, body: JSON.stringify(body) });

const fetchMock = vi.fn();
beforeEach(() => {
  inserts.length = 0;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.TURNSTILE_SECRET_KEY;
});

describe("verifyTurnstile", () => {
  it("is skipped (and never calls Cloudflare) when no secret is configured", async () => {
    expect(await verifyTurnstile(undefined, null)).toEqual({ ok: true, skipped: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires a token once a secret is configured", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    expect(await verifyTurnstile(undefined, null)).toEqual({ ok: false, reason: "missing_token" });
    expect(await verifyTurnstile("", null)).toEqual({ ok: false, reason: "missing_token" });
    expect(await verifyTurnstile("x".repeat(3000), null)).toEqual({ ok: false, reason: "missing_token" });
  });

  it("posts secret + token + ip to Cloudflare and accepts success:true", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
    expect(await verifyTurnstile("tok", "198.51.100.4")).toEqual({ ok: true, skipped: false });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const sent = init.body as URLSearchParams;
    expect(sent.get("secret")).toBe("secret");
    expect(sent.get("response")).toBe("tok");
    expect(sent.get("remoteip")).toBe("198.51.100.4");
  });

  it("rejects success:false", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ success: false }) });
    expect(await verifyTurnstile("tok", null)).toEqual({ ok: false, reason: "rejected" });
  });

  it("fails CLOSED if Cloudflare is unreachable", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockRejectedValue(new Error("network down"));
    expect(await verifyTurnstile("tok", null)).toEqual({ ok: false, reason: "unreachable" });
    spy.mockRestore();
  });
});

describe("POST /api/projects with Turnstile configured", () => {
  beforeEach(() => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
  });

  it("403s and writes NOTHING when the token is missing", async () => {
    const res = await POST(req(valid));
    expect(res.status).toBe(403);
    expect(inserts).toHaveLength(0);
  });

  it("403s and writes NOTHING when Cloudflare rejects the token", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ success: false }) });
    const res = await POST(req({ ...valid, turnstileToken: "bad" }));
    expect(res.status).toBe(403);
    expect(inserts).toHaveLength(0);
  });

  it("503s (retryable) when Cloudflare is down, still writing nothing", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockRejectedValue(new Error("down"));
    const res = await POST(req({ ...valid, turnstileToken: "t" }));
    expect(res.status).toBe(503);
    expect(inserts).toHaveLength(0);
    spy.mockRestore();
  });

  it("creates the project when the token verifies", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
    const res = await POST(req({ ...valid, turnstileToken: "good" }));
    expect(res.status).toBe(201);
    expect(inserts).toContain("projects");
  });
});
