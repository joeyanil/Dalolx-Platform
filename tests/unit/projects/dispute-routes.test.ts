import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ user: { id: "u1" } as { id: string } | null, founder: true, rpcError: null as null | { message: string }, rpcData: "d1" as unknown }));
const rpc = vi.fn(async (_n: string, _a?: unknown) => ({ data: s.rpcData, error: s.rpcError }));
const audit = vi.fn(async (..._a: unknown[]) => {});
const notifyOpen = vi.fn(async (..._a: unknown[]) => {});
const notifyResolved = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/server/supabase/server-client", () => ({ createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user: s.user } }) }, rpc: async () => ({ data: s.founder }) }) }));
vi.mock("@/server/supabase/admin-client", () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: (...a: unknown[]) => audit(...a) }));
vi.mock("@/server/notifications/domain-events", () => ({ notifyProjectDisputeOpened: (...a: unknown[]) => notifyOpen(...a), notifyDisputeResolved: (...a: unknown[]) => notifyResolved(...a) }));
import { POST as open } from "@/app/api/disputes/route";
import { POST as resolve } from "@/app/api/disputes/[id]/resolve/route";

const PID = "11111111-1111-1111-1111-111111111111";
const DID = "22222222-2222-2222-2222-222222222222";
const req = (b: unknown) => new Request("http://x", { method: "POST", body: b === undefined ? undefined : JSON.stringify(b) }) as never;
beforeEach(() => { s.user = { id: "u1" }; s.founder = true; s.rpcError = null; s.rpcData = "d1"; [rpc, audit, notifyOpen, notifyResolved].forEach((m) => m.mockClear()); });

describe("POST /api/disputes", () => {
  it("400 for a missing project or reason; 401 without a session; nothing reaches the database", async () => {
    expect((await open(req({ reason: "x" }))).status).toBe(400);
    expect((await open(req({ projectId: PID, reason: "   " }))).status).toBe(400);
    s.user = null; expect((await open(req({ projectId: PID, reason: "x" }))).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("opens through fn_open_dispute as the SESSION user, audits and notifies, 201", async () => {
    const res = await open(req({ projectId: PID, reason: "Not as agreed", description: "details" }));
    expect(res.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith("fn_open_dispute", { p_project_id: PID, p_actor_id: "u1", p_reason: "Not as agreed", p_description: "details", p_milestone_id: null });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "DISPUTE_OPENED", actorId: "u1" });
    expect(notifyOpen).toHaveBeenCalledTimes(1);
  });
  it.each([["only a member of the client organization", 403], ["project not found", 404], ["this project already has an open dispute", 409], ["invalid transition submitted -> disputed", 422]])("maps the database refusal %s to %i without writing an audit entry or notifying", async (msg, status) => {
    s.rpcError = { message: msg };
    expect((await open(req({ projectId: PID, reason: "x" }))).status).toBe(status);
    expect(audit).not.toHaveBeenCalled();
    expect(notifyOpen).not.toHaveBeenCalled();
  });
});

describe("POST /api/disputes/:id/resolve — founder/owner only", () => {
  const ctx = (id = DID) => ({ params: Promise.resolve({ id }) });
  it("403 for anyone who is not founder/owner (a project manager is not enough), and nothing is resolved", async () => {
    s.founder = false;
    expect((await resolve(req({ resolution: "ok" }), ctx())).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("400 for a bad id or a missing resolution; 401 without a session", async () => {
    expect((await resolve(req({ resolution: "ok" }), ctx("nope"))).status).toBe(400);
    expect((await resolve(req({ resolution: "" }), ctx())).status).toBe(400);
    s.user = null; expect((await resolve(req({ resolution: "ok" }), ctx())).status).toBe(401);
  });
  it("resolves atomically through one function call (default outcome back_to_review), audits, notifies the client", async () => {
    s.rpcData = PID;
    const res = await resolve(req({ resolution: "Agreed a corrected scope" }), ctx());
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("fn_resolve_dispute", { p_dispute_id: DID, p_actor_id: "u1", p_resolution: "Agreed a corrected scope", p_outcome: "back_to_review" });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "DISPUTE_RESOLVED", metadata: { project_id: PID, outcome: "back_to_review" } });
    expect(notifyResolved).toHaveBeenCalledTimes(1);
  });
  it("accepts the rework outcome and rejects unknown ones", async () => {
    await resolve(req({ resolution: "x", outcome: "rework" }), ctx());
    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_outcome: "rework" });
    expect((await resolve(req({ resolution: "x", outcome: "refund" }), ctx())).status).toBe(400);
  });
  it.each([["dispute already resolved", 409], ["dispute not found", 404], ["only a founder or the owner", 403]])("maps %s to %i with no audit or notification", async (msg, status) => {
    s.rpcError = { message: msg };
    expect((await resolve(req({ resolution: "x" }), ctx())).status).toBe(status);
    expect(audit).not.toHaveBeenCalled();
    expect(notifyResolved).not.toHaveBeenCalled();
  });
});
