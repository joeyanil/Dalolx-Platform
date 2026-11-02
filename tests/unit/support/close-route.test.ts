import { beforeEach, describe, expect, it, vi } from "vitest";

const s = { user: { id: "u1" } as { id: string } | null, rpcError: null as string | null };
const rpc = vi.fn(async (_fn: string, _a: Record<string, unknown>) => ({ data: null, error: s.rpcError ? { message: s.rpcError } : null }));
const audit = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/server/supabase/server-client", () => ({ createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user: s.user } }) } }) }));
vi.mock("@/server/supabase/admin-client", () => ({ createAdminClient: () => ({ rpc: (fn: string, a: Record<string, unknown>) => rpc(fn, a) }) }));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: (...a: unknown[]) => audit(...a) }));

import { POST } from "@/app/api/support-requests/[id]/close/route";

const ID = "11111111-1111-1111-1111-111111111111";
const call = (id = ID) => POST(new Request("http://x", { method: "POST" }) as never, { params: Promise.resolve({ id }) });
beforeEach(() => { s.user = { id: "u1" }; s.rpcError = null; rpc.mockClear(); audit.mockClear(); });

describe("POST /api/support-requests/:id/close (client)", () => {
  it("401 without a session and 400 for a bad id — the database is untouched", async () => {
    s.user = null;
    expect((await call()).status).toBe(401);
    s.user = { id: "u1" };
    expect((await call("nope")).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("200: closes AS THE SESSION USER and audits it", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("fn_close_support_request", { p_actor: "u1", p_id: ID });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "SUPPORT_REQUEST_CLOSED", entityId: ID, actorId: "u1" });
  });
  it.each([
    ["only a member of the requesting organization may close this request", 403],
    ["support request not found", 404],
    ["this request is already closed", 409],
  ])("database refusal %j → %i and nothing is audited", async (message, status) => {
    s.rpcError = message;
    expect((await call()).status).toBe(status);
    expect(audit).not.toHaveBeenCalled();
  });
  it("an unknown database failure is a generic 500 that leaks nothing", async () => {
    s.rpcError = 'relation "secret" does not exist';
    const res = await call();
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret");
  });
});
