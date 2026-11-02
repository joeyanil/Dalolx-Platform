import { beforeEach, describe, expect, it, vi } from "vitest";

const inserts: { table: string; row: Record<string, unknown> }[] = [];
let limiterAllowed = true;

vi.mock("@/server/supabase/admin-client", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      insert: (row: Record<string, unknown>) => {
        inserts.push({ table, row });
        return { select: () => ({ single: async () => ({ data: { id: `${table}-id` }, error: null }) }) };
      },
    }),
  }),
}));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: vi.fn(async () => {}) }));
vi.mock("@/server/notifications/domain-events", () => ({ notifyProjectSubmitted: vi.fn(async () => {}) }));
vi.mock("@/server/rate-limit/limiter", () => ({
  checkRateLimit: vi.fn(async () => ({ allowed: limiterAllowed, limit: 5, count: limiterAllowed ? 1 : 6 })),
}));

import { checkRateLimit } from "@/server/rate-limit/limiter";
import { POST } from "@/app/api/projects/route";
import { NextRequest } from "next/server";

const valid = {
  organizationName: "Acme", contactName: "Ada", contactEmail: "ada@acme.test", title: "Portal",
  description: "A customer portal for our clinics.", commercialModel: "custom_quote", deliveryModel: "hybrid",
};
const req = (body: unknown, ip = "203.0.113.9") =>
  new NextRequest("http://localhost/api/projects", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip, "cf-connecting-ip": ip }, body: JSON.stringify(body) });

beforeEach(() => {
  inserts.length = 0;
  limiterAllowed = true;
  vi.mocked(checkRateLimit).mockClear();
});

describe("POST /api/projects (public intake)", () => {
  it("creates the org, project and requirements for a valid brief", async () => {
    const res = await POST(req(valid));
    expect(res.status).toBe(201);
    expect(inserts.map((i) => i.table)).toEqual(expect.arrayContaining(["organizations", "projects", "project_requirements"]));
  });

  it("drops a honeypot-filled submission: success-shaped response, NOTHING written, limiter untouched", async () => {
    const res = await POST(req({ ...valid, website: "http://spam.example" }));
    expect(res.status).toBe(201);
    expect(inserts).toHaveLength(0);
    expect(checkRateLimit).not.toHaveBeenCalled();
  });

  it("returns 429 and writes nothing once the per-IP limit is hit", async () => {
    limiterAllowed = false;
    const res = await POST(req(valid));
    expect(res.status).toBe(429);
    expect(inserts).toHaveLength(0);
  });

  it("scopes the limit to the caller's IP using the seeded setting key", async () => {
    await POST(req(valid, "198.51.100.7"));
    expect(checkRateLimit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      settingKey: "rate_limit.public_intake_per_day_per_ip", ip: "198.51.100.7",
    }));
  });

  it("still rejects invalid input with 400 before touching the database", async () => {
    const res = await POST(req({ ...valid, contactEmail: "not-an-email" }));
    expect(res.status).toBe(400);
    expect(inserts).toHaveLength(0);
  });
});
