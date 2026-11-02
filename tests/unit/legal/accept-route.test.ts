import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { user: { id: "session-user" } as { id: string } | null, result: { recorded: 1, rejected: [] as string[] } };
const record = vi.fn(async (..._a: unknown[]) => state.result);
const audit = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/server/supabase/server-client", () => ({ createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }) }));
vi.mock("@/server/supabase/admin-client", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: (...a: unknown[]) => audit(...a) }));
vi.mock("@/server/legal/legal-acceptance", () => ({ recordAccountAcceptances: (...a: unknown[]) => record(...a) }));

import { POST } from "@/app/api/legal/accept/route";

const req = (body: unknown) => new Request("http://x/api/legal/accept", { method: "POST", body: JSON.stringify(body) }) as never;
beforeEach(() => { state.user = { id: "session-user" }; state.result = { recorded: 1, rejected: [] }; record.mockClear(); audit.mockClear(); });

describe("POST /api/legal/accept", () => {
  it("401 without a session, and records nothing", async () => {
    state.user = null;
    expect((await POST(req({ acceptances: [{ documentKey: "terms_of_service", version: 2 }] }))).status).toBe(401);
    expect(record).not.toHaveBeenCalled();
  });
  it("400 for malformed bodies", async () => {
    for (const body of [null, {}, { acceptances: [] }, { acceptances: [{ documentKey: "terms_of_service" }] }, { acceptances: [{ documentKey: "x", version: 0 }] }, { acceptances: [{ documentKey: "x", version: 1.5 }] }]) {
      expect((await POST(req(body))).status).toBe(400);
    }
    expect(record).not.toHaveBeenCalled();
  });
  it("records for the SESSION user, never for a user id supplied in the body (no accepting on someone else's behalf)", async () => {
    await POST(req({ userId: "someone-else", acceptances: [{ documentKey: "terms_of_service", version: 2 }] }));
    expect(record.mock.calls[0]![1]).toBe("session-user");
    expect(record.mock.calls[0]![3]).toBe(false); // not at sign-up
  });
  it("200 with a count, and writes one audit entry listing the exact versions", async () => {
    const res = await POST(req({ acceptances: [{ documentKey: "terms_of_service", version: 4 }, { documentKey: "privacy_policy", version: 2 }] }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "accepted", recorded: 1 });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "LEGAL_DOCUMENTS_ACCEPTED", actorId: "session-user", metadata: { documents: ["terms_of_service@4", "privacy_policy@2"] } });
  });
  it("422 with a refresh hint if any document is refused, and no audit entry for an acceptance that did not happen", async () => {
    state.result = { recorded: 0, rejected: ["terms_of_service"] };
    const res = await POST(req({ acceptances: [{ documentKey: "terms_of_service", version: 99 }] }));
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/refresh/);
    expect(audit).not.toHaveBeenCalled();
  });
  it("a repeat acceptance (nothing newly recorded) succeeds quietly without a duplicate audit entry", async () => {
    state.result = { recorded: 0, rejected: [] };
    expect((await POST(req({ acceptances: [{ documentKey: "terms_of_service", version: 2 }] }))).status).toBe(200);
    expect(audit).not.toHaveBeenCalled();
  });
});
