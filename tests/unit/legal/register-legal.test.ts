/** Sign-up and legal acceptance (Master Spec §15.2): published documents are required at exact versions; unpublished ones are not. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const s = vi.hoisted(() => ({
  docs: [] as { documentKey: string; version: number; title: string; slug: string }[],
  signUp: vi.fn(async (..._a: unknown[]): Promise<{ data: { user: { id: string } | null }; error: unknown }> => ({ data: { user: { id: "new-user" } }, error: null })),
  record: vi.fn(async (..._a: unknown[]) => ({ recorded: 2, rejected: [] as string[] })),
}));

vi.mock("@/server/rate-limit/limiter", () => ({ checkRateLimit: async () => ({ allowed: true }) }));
vi.mock("@/server/supabase/admin-client", () => ({
  createAdminClient: () => ({ from: () => ({ insert: async () => ({ error: null }), upsert: async () => ({ error: null }) }), rpc: async () => ({ data: true, error: null }) }),
}));
vi.mock("@/server/supabase/server-client", () => ({ createServerSupabaseClient: async () => ({ auth: { signUp: s.signUp } }) }));
vi.mock("@/server/security/turnstile", () => ({ verifyTurnstile: async () => ({ ok: true }) }));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: async () => {} }));
vi.mock("@/server/legal/legal-acceptance", () => ({
  getPublishedAccountLegalDocs: async () => s.docs,
  recordAccountAcceptances: (...a: unknown[]) => s.record(...a),
}));

import { POST } from "@/app/api/auth/register/route";

const TERMS = { documentKey: "terms_of_service", version: 2, title: "Terms of Service", slug: "terms" };
const PRIVACY = { documentKey: "privacy_policy", version: 3, title: "Privacy Policy", slug: "privacy" };
const base = { email: "new@example.com", password: "a-Long-Passw0rd!", fullName: "New Person" };
const post = (body: Record<string, unknown>) =>
  POST(new NextRequest("http://localhost/api/auth/register", {
    method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9" }, body: JSON.stringify(body),
  }));

beforeEach(() => { s.docs = []; s.signUp.mockClear(); s.record.mockClear(); vi.spyOn(console, "error").mockImplementation(() => {}); });

describe("POST /api/auth/register — legal acceptance", () => {
  it("while NOTHING is published, sign-up works with no acceptance (the placeholder period)", async () => {
    const res = await post(base);
    expect(res.status).not.toBe(400);
    expect(s.signUp).toHaveBeenCalled();
    expect(s.record).not.toHaveBeenCalled();
  });

  it("a published document that was not accepted is a 400 and creates NO account", async () => {
    s.docs = [TERMS, PRIVACY];
    const res = await post({ ...base, legalAcceptances: [{ documentKey: "terms_of_service", version: 2 }] });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Terms of Service and Privacy Policy/);
    expect(s.signUp).not.toHaveBeenCalled();
  });

  it("no acceptances at all is also refused when documents are published", async () => {
    s.docs = [TERMS];
    expect((await post(base)).status).toBe(400);
    expect(s.signUp).not.toHaveBeenCalled();
  });

  it("accepting everything published creates the account and records exactly what was ticked, as a sign-up", async () => {
    s.docs = [TERMS, PRIVACY];
    const ticked = [{ documentKey: "terms_of_service", version: 2 }, { documentKey: "privacy_policy", version: 3 }];
    const res = await post({ ...base, legalAcceptances: ticked });
    expect(res.status).not.toBe(400);
    expect(s.signUp).toHaveBeenCalledTimes(1);
    expect(s.record).toHaveBeenCalledTimes(1);
    expect(s.record.mock.calls[0]!.slice(1)).toEqual(["new-user", ticked, true]);
  });

  it("only the published subset is required: Terms published, Privacy still a placeholder", async () => {
    s.docs = [TERMS];
    const res = await post({ ...base, legalAcceptances: [{ documentKey: "terms_of_service", version: 2 }] });
    expect(res.status).not.toBe(400);
  });

  it("if recording fails after the account exists, registration still succeeds (the dashboard gate will re-ask)", async () => {
    s.docs = [TERMS];
    s.record.mockResolvedValueOnce({ recorded: 0, rejected: ["terms_of_service"] });
    const res = await post({ ...base, legalAcceptances: [{ documentKey: "terms_of_service", version: 2 }] });
    expect(res.status).not.toBe(400);
    expect(res.status).toBeLessThan(500);
  });

  it("the answer to a duplicate email does not depend on legal acceptance state (no new enumeration signal)", async () => {
    s.docs = [TERMS];
    s.signUp.mockResolvedValueOnce({ data: { user: null }, error: null });
    const dup = await post({ ...base, legalAcceptances: [{ documentKey: "terms_of_service", version: 2 }] });
    s.signUp.mockResolvedValueOnce({ data: { user: { id: "new-user" } }, error: null });
    const fresh = await post({ ...base, legalAcceptances: [{ documentKey: "terms_of_service", version: 2 }] });
    expect(dup.status).toBe(fresh.status);
    expect(await dup.json()).toEqual(await fresh.json());
  });
});
