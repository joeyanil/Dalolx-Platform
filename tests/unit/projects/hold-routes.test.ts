import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const state = { user: { id: "u1" } as { id: string } | null, canManage: true, rpcError: null as { message: string } | null, rpcData: "in_progress" as unknown };
const adminRpc = vi.fn(async (_name: string, _args?: unknown) => ({ data: state.rpcData, error: state.rpcError }));
const audit = vi.fn(async (..._a: unknown[]) => {});
const notifyOnHold = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/server/notifications/domain-events", () => ({ notifyProjectOnHold: (...a: unknown[]) => notifyOnHold(...a) }));

vi.mock("@/server/supabase/server-client", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    rpc: async () => ({ data: state.canManage }),
  }),
}));
vi.mock("@/server/supabase/admin-client", () => ({ createAdminClient: () => ({ rpc: adminRpc }) }));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: (...a: unknown[]) => audit(...a) }));

import { POST as hold } from "@/app/api/projects/[id]/hold/route";
import { POST as resume } from "@/app/api/projects/[id]/resume/route";

const ID = "11111111-1111-1111-1111-111111111111";
const req = (body?: unknown) => new Request("http://x/api", { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }) as never;
const ctx = (id = ID) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  state.user = { id: "u1" }; state.canManage = true; state.rpcError = null; state.rpcData = "in_progress";
  adminRpc.mockClear(); audit.mockClear(); notifyOnHold.mockClear();
});

describe("POST /api/projects/:id/hold", () => {
  it("401 without a session, 403 without manage_projects — and neither touches the database", async () => {
    state.user = null;
    expect((await hold(req({ waitingOn: "client" }), ctx())).status).toBe(401);
    state.user = { id: "u1" }; state.canManage = false;
    expect((await hold(req({ waitingOn: "client" }), ctx())).status).toBe(403);
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("400 for a bad id or a bad waitingOn", async () => {
    expect((await hold(req({ waitingOn: "client" }), ctx("nope"))).status).toBe(400);
    expect((await hold(req({ waitingOn: "nobody" }), ctx())).status).toBe(400);
    expect((await hold(req({}), ctx())).status).toBe(400);
    expect((await hold(req(), ctx())).status).toBe(400);
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("puts the project on hold through fn_hold_project, as the signed-in user, and audits it", async () => {
    const res = await hold(req({ waitingOn: "payment", reason: "  awaiting wire  " }), ctx());
    expect(res.status).toBe(200);
    expect(adminRpc).toHaveBeenCalledWith("fn_hold_project", { p_project_id: ID, p_actor_id: "u1", p_waiting_on: "payment", p_reason: "awaiting wire" });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "PROJECT_PUT_ON_HOLD", entityType: "projects", entityId: ID, actorId: "u1" });
  });
  it("tells the client straight away, with who the project is waiting on", async () => {
    await hold(req({ waitingOn: "team" }), ctx());
    expect(notifyOnHold).toHaveBeenCalledTimes(1);
    expect(notifyOnHold.mock.calls[0]!.slice(1)).toEqual([ID, "team"]);
  });
  it("does NOT tell the client about a hold that did not happen", async () => {
    state.rpcError = { message: "invalid transition submitted -> on_hold" };
    await hold(req({ waitingOn: "client" }), ctx());
    expect(notifyOnHold).not.toHaveBeenCalled();
  });
  it("422 with a friendly message when the workflow refuses, and no audit entry for a hold that didn't happen", async () => {
    state.rpcError = { message: "invalid transition submitted -> on_hold — rejected" };
    const res = await hold(req({ waitingOn: "client" }), ctx());
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/cannot be put on hold/);
    expect(audit).not.toHaveBeenCalled();
  });
});

describe("POST /api/projects/:id/resume", () => {
  it("is team-only", async () => {
    state.canManage = false;
    expect((await resume(req({}), ctx())).status).toBe(403);
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("resumes via fn_resume_project and reports where the project went back to", async () => {
    state.rpcData = "in_progress";
    const res = await resume(req({ reason: "logo received" }), ctx());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "in_progress" });
    expect(adminRpc).toHaveBeenCalledWith("fn_resume_project", { p_project_id: ID, p_actor_id: "u1", p_reason: "logo received" });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "PROJECT_RESUMED_FROM_HOLD" });
  });
  it("422 when the project is not on hold", async () => {
    state.rpcError = { message: "project is not on hold" };
    expect((await resume(req({}), ctx())).status).toBe(422);
  });
});

describe("the reminder job never decides for a human (Master Spec §5.3: 'never auto-cancels or auto-resumes')", () => {
  const code = ["src/server/jobs/on-hold-reminders.ts", "src/domain/projects/hold-ladder.ts"]
    .map((f) => readFileSync(f, "utf8").split("\n").filter((l) => !l.trim().startsWith("*") && !l.trim().startsWith("//") && !l.trim().startsWith("/*")).join("\n"))
    .join("\n");
  it("no transition, resume, cancel or refund call exists in the job or the policy", () => {
    expect(code).not.toMatch(/fn_transition_project_status|fn_resume_project|fn_hold_project|cancel|refund|update\(/i);
  });
});
