import { beforeEach, describe, expect, it, vi } from "vitest";

const ME = "99999999-9999-4999-8999-999999999999"; // a real uuid, so "assign to myself" passes validation and reaches the notify decision

const state = {
  user: { id: ME } as { id: string } | null,
  perms: { fn_has_permission: true, fn_is_founder_or_owner: false, fn_is_team: true } as Record<string, boolean>,
  rpcError: null as { message: string } | null,
  rpcData: "t1" as unknown,
  current: { title: "Old title", assignee_id: "oldA", due_date: "2026-11-01" } as Record<string, unknown> | null,
};
const adminRpc = vi.fn(async (_n: string, _a?: unknown) => ({ data: state.rpcData, error: state.rpcError }));
const audit = vi.fn(async (..._a: unknown[]) => {});
const securityEvent = vi.fn(async (..._a: unknown[]) => {});
const notifyAssigned = vi.fn(async (..._a: unknown[]) => {});

vi.mock("@/server/supabase/server-client", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    rpc: async (fn: string) => ({ data: state.perms[fn] ?? false }),
  }),
}));
vi.mock("@/server/supabase/admin-client", () => ({
  createAdminClient: () => ({
    rpc: adminRpc,
    from: () => { const c: Record<string, unknown> = {}; c.select = () => c; c.eq = () => c; c.maybeSingle = async () => ({ data: state.current }); return c; },
  }),
}));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: (...a: unknown[]) => audit(...a) }));
vi.mock("@/server/audit/security-event", () => ({ recordSecurityEvent: (...a: unknown[]) => securityEvent(...a) }));
vi.mock("@/server/notifications/domain-events", () => ({ notifyTaskAssigned: (...a: unknown[]) => notifyAssigned(...a) }));

import { POST as create } from "@/app/api/projects/[id]/tasks/route";
import { PATCH as patch, DELETE as remove } from "@/app/api/tasks/[id]/route";

const PID = "11111111-1111-1111-1111-111111111111";
const TID = "22222222-2222-2222-2222-222222222222";
const ASSIGNEE = "33333333-3333-3333-3333-333333333333";
const req = (body?: unknown, method = "POST") => new Request("http://x/api", { method, body: body === undefined ? undefined : JSON.stringify(body) }) as never;
const pctx = (id = PID) => ({ params: Promise.resolve({ id }) });
const tctx = (id = TID) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  state.user = { id: ME };
  state.perms = { fn_has_permission: true, fn_is_founder_or_owner: false, fn_is_team: true };
  state.rpcError = null; state.rpcData = "t1";
  state.current = { title: "Old title", assignee_id: "oldA", due_date: "2026-11-01" };
  for (const f of [adminRpc, audit, securityEvent, notifyAssigned]) f.mockClear();
});

describe("POST /api/projects/[id]/tasks", () => {
  it("401 without a session", async () => {
    state.user = null;
    expect((await create(req({ title: "Fix login" }), pctx())).status).toBe(401);
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("403 without the project-management permission and not founder/owner — security event, DB never called", async () => {
    state.perms = { fn_has_permission: false, fn_is_founder_or_owner: false, fn_is_team: true };
    expect((await create(req({ title: "Fix login" }), pctx())).status).toBe(403);
    expect(securityEvent).toHaveBeenCalledTimes(1);
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("a founder/owner passes even without the permission key", async () => {
    state.perms = { fn_has_permission: false, fn_is_founder_or_owner: true, fn_is_team: false };
    expect((await create(req({ title: "Fix login" }), pctx())).status).toBe(201);
  });
  it("400 for a bad project id, a short title, a bad assignee, a pre-2020 due date, no body", async () => {
    expect((await create(req({ title: "Fix login" }), pctx("nope"))).status).toBe(400);
    for (const b of [{ title: "x" }, { title: "Fix login", assigneeId: "nope" }, { title: "Fix login", dueDate: "2019-05-05" }, undefined]) {
      expect((await create(req(b), pctx())).status).toBe(400);
    }
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("201: calls fn_create_task as the signed-in user, audits, and notifies a DIFFERENT assignee", async () => {
    const res = await create(req({ title: "  Fix login  ", assigneeId: ASSIGNEE, dueDate: "2026-12-01" }), pctx());
    expect(res.status).toBe(201);
    expect(adminRpc).toHaveBeenCalledWith("fn_create_task", { p_actor: ME, p_project_id: PID, p_title: "Fix login", p_assignee: ASSIGNEE, p_due: "2026-12-01" });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "TASK_CREATED", entityId: "t1" }));
    expect(notifyAssigned).toHaveBeenCalledWith(expect.anything(), "t1", ASSIGNEE);
  });
  it("self-assignment and no assignee never notify", async () => {
    await create(req({ title: "Fix login", assigneeId: ME }), pctx());
    await create(req({ title: "Fix login" }), pctx());
    expect(notifyAssigned).not.toHaveBeenCalled();
  });
  it("maps database refusals without leaking their text: unknown project 404, non-team assignee 422, anything else 500", async () => {
    for (const [message, status] of [["project not found", 404], ["a task can only be assigned to a team member", 422], ["only project managers may create tasks", 403], ["weird internal failure", 500]] as const) {
      state.rpcError = { message };
      const res = await create(req({ title: "Fix login", assigneeId: ASSIGNEE }), pctx());
      expect(res.status, message).toBe(status);
      if (status === 500) expect(JSON.stringify(await res.json())).not.toContain("weird");
    }
    expect(notifyAssigned).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/tasks/[id] — status", () => {
  it("401; 403 for a non-team caller before the DB is called; 400 for an unknown status or a bad id", async () => {
    state.user = null;
    expect((await patch(req({ status: "done" }, "PATCH"), tctx())).status).toBe(401);
    state.user = { id: ME };
    state.perms = { fn_has_permission: false, fn_is_founder_or_owner: false, fn_is_team: false };
    expect((await patch(req({ status: "done" }, "PATCH"), tctx())).status).toBe(403);
    expect(adminRpc).not.toHaveBeenCalled();
    state.perms = { fn_has_permission: false, fn_is_founder_or_owner: false, fn_is_team: true };
    expect((await patch(req({ status: "blocked" }, "PATCH"), tctx())).status).toBe(400);
    expect((await patch(req({ status: "done" }, "PATCH"), tctx("nope"))).status).toBe(400);
  });
  it("any team member reaches the DB function (it decides assignee-or-manager); a database refusal becomes 403", async () => {
    state.perms = { fn_has_permission: false, fn_is_founder_or_owner: false, fn_is_team: true };
    state.rpcError = { message: "only the assignee or a project manager may change this task" };
    expect((await patch(req({ status: "done" }, "PATCH"), tctx())).status).toBe(403);
    expect(adminRpc).toHaveBeenCalledWith("fn_set_task_status", { p_actor: ME, p_task_id: TID, p_status: "done" });
    expect(audit).not.toHaveBeenCalled();
  });
  it("200 audits the change with from/to; an unchanged status is not audited", async () => {
    state.rpcData = "todo";
    expect((await patch(req({ status: "in_progress" }, "PATCH"), tctx())).status).toBe(200);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "TASK_UPDATED", metadata: { status_from: "todo", status_to: "in_progress" } }));
    audit.mockClear();
    state.rpcData = "done";
    await patch(req({ status: "done" }, "PATCH"), tctx());
    expect(audit).not.toHaveBeenCalled();
  });
  it("404 for an unknown task", async () => {
    state.rpcError = { message: "task not found" };
    expect((await patch(req({ status: "done" }, "PATCH"), tctx())).status).toBe(404);
  });
});

describe("PATCH /api/tasks/[id] — fields (managers only)", () => {
  it("403 for a non-manager (security event, no DB call) even if they are the assignee", async () => {
    state.perms = { fn_has_permission: false, fn_is_founder_or_owner: false, fn_is_team: true };
    expect((await patch(req({ title: "New title" }, "PATCH"), tctx())).status).toBe(403);
    expect(securityEvent).toHaveBeenCalledTimes(1);
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("400 for an empty update, an update mixing status and fields, or a bad due date", async () => {
    for (const b of [{}, { status: "done", title: "New title" }, { dueDate: "2019-01-01" }, { title: "x" }]) {
      expect((await patch(req(b, "PATCH"), tctx())).status, JSON.stringify(b)).toBe(400);
    }
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("404 when the task does not exist", async () => {
    state.current = null;
    expect((await patch(req({ title: "New title" }, "PATCH"), tctx())).status).toBe(404);
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("only the changed fields are replaced; the others keep their current value", async () => {
    state.rpcData = "oldA";
    expect((await patch(req({ title: "Better title" }, "PATCH"), tctx())).status).toBe(200);
    expect(adminRpc).toHaveBeenCalledWith("fn_update_task", { p_actor: ME, p_task_id: TID, p_title: "Better title", p_assignee: "oldA", p_due: "2026-11-01" });
    expect(notifyAssigned).not.toHaveBeenCalled();
    await patch(req({ assigneeId: null, dueDate: null }, "PATCH"), tctx());
    expect(adminRpc).toHaveBeenLastCalledWith("fn_update_task", { p_actor: ME, p_task_id: TID, p_title: "Old title", p_assignee: null, p_due: null });
  });
  it("a NEW assignee other than the caller is notified; the same assignee, the caller themselves, or unassigning are not", async () => {
    state.rpcData = "oldA";
    await patch(req({ assigneeId: ASSIGNEE }, "PATCH"), tctx());
    expect(notifyAssigned).toHaveBeenCalledWith(expect.anything(), TID, ASSIGNEE);
    notifyAssigned.mockClear();
    await patch(req({ assigneeId: "44444444-4444-4444-4444-444444444444" }, "PATCH"), tctx()).catch(() => {});
    notifyAssigned.mockClear();
    state.current = { title: "Old title", assignee_id: ASSIGNEE, due_date: null };
    state.rpcData = ASSIGNEE;
    await patch(req({ assigneeId: ASSIGNEE }, "PATCH"), tctx());   // unchanged
    await patch(req({ assigneeId: ME }, "PATCH"), tctx());       // yourself (uuid check below)
    await patch(req({ assigneeId: null }, "PATCH"), tctx());       // unassign
    expect(notifyAssigned).not.toHaveBeenCalled();
  });
  it("a non-team assignee refusal is a 422", async () => {
    state.rpcError = { message: "a task can only be assigned to a team member" };
    expect((await patch(req({ assigneeId: ASSIGNEE }, "PATCH"), tctx())).status).toBe(422);
  });
});

describe("DELETE /api/tasks/[id]", () => {
  it("401 / 403 (non-manager: security event, DB never called) / 400 bad id / 404 unknown", async () => {
    state.user = null;
    expect((await remove(req(undefined, "DELETE"), tctx())).status).toBe(401);
    state.user = { id: ME };
    state.perms = { fn_has_permission: false, fn_is_founder_or_owner: false, fn_is_team: true };
    expect((await remove(req(undefined, "DELETE"), tctx())).status).toBe(403);
    expect(securityEvent).toHaveBeenCalled();
    expect(adminRpc).not.toHaveBeenCalled();
    state.perms = { fn_has_permission: true, fn_is_founder_or_owner: false, fn_is_team: true };
    expect((await remove(req(undefined, "DELETE"), tctx("nope"))).status).toBe(400);
    state.rpcError = { message: "task not found" };
    expect((await remove(req(undefined, "DELETE"), tctx())).status).toBe(404);
  });
  it("200: calls fn_delete_task and audits TASK_DELETED", async () => {
    expect((await remove(req(undefined, "DELETE"), tctx())).status).toBe(200);
    expect(adminRpc).toHaveBeenCalledWith("fn_delete_task", { p_actor: ME, p_task_id: TID });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "TASK_DELETED", entityId: TID }));
  });
});
