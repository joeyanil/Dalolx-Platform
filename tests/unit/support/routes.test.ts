import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const s = {
  user: { id: "u1" } as { id: string } | null,
  session: {} as Record<string, boolean>,
  rpcError: null as string | null,
  rpcData: "req-1" as unknown,
  limit: { allowed: true, limit: 5, count: 0 },
};
const rpc = vi.fn(async (_fn: string, _a: Record<string, unknown>) => ({ data: s.rpcError ? null : s.rpcData, error: s.rpcError ? { message: s.rpcError } : null }));
const insertEvent = vi.fn(async (_row: Record<string, unknown>) => ({ error: null }));
const audit = vi.fn(async (..._a: unknown[]) => {});
const securityEvent = vi.fn(async (..._a: unknown[]) => {});
const limiter = vi.fn(async (..._a: unknown[]) => s.limit);
const notifySubmitted = vi.fn(async (..._a: unknown[]) => {});
const notifyUpdated = vi.fn(async (..._a: unknown[]) => {});

vi.mock("@/server/supabase/server-client", () => ({
  createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user: s.user } }) }, rpc: async (fn: string) => ({ data: s.session[fn] ?? false, error: null }) }),
}));
vi.mock("@/server/supabase/admin-client", () => ({ createAdminClient: () => ({ rpc: (fn: string, a: Record<string, unknown>) => rpc(fn, a), from: () => ({ insert: (r: Record<string, unknown>) => insertEvent(r) }) }) }));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: (...a: unknown[]) => audit(...a) }));
vi.mock("@/server/audit/security-event", () => ({ recordSecurityEvent: (...a: unknown[]) => securityEvent(...a) }));
vi.mock("@/server/rate-limit/limiter", () => ({ checkRateLimit: (...a: unknown[]) => limiter(...a) }));
vi.mock("@/server/notifications/domain-events", () => ({ notifySupportRequestSubmitted: (...a: unknown[]) => notifySubmitted(...a), notifySupportRequestUpdated: (...a: unknown[]) => notifyUpdated(...a) }));

import { POST as submit } from "@/app/api/support-requests/route";
import { PATCH as handle } from "@/app/api/support-requests/[id]/route";

const ID = "11111111-1111-1111-1111-111111111111";
const PROJECT = "22222222-2222-2222-2222-222222222222";
const good = { category: "project", subject: "Cannot see my invoice", body: "I cannot find the invoice for the deposit." };
const post = (body?: unknown) => submit(new NextRequest("http://x/api/support-requests", { method: "POST", body: body === undefined ? undefined : JSON.stringify(body), headers: { "cf-connecting-ip": "203.0.113.5" } }));
const patch = (body?: unknown, id = ID) => handle(new NextRequest(`http://x/api/support-requests/${id}`, { method: "PATCH", body: body === undefined ? undefined : JSON.stringify(body), headers: { "cf-connecting-ip": "203.0.113.5" } }), { params: Promise.resolve({ id }) });

beforeEach(() => {
  s.user = { id: "u1" }; s.session = { fn_has_permission: true, fn_is_founder_or_owner: false }; s.rpcError = null; s.rpcData = "req-1"; s.limit = { allowed: true, limit: 5, count: 0 };
  for (const f of [rpc, insertEvent, audit, securityEvent, limiter, notifySubmitted, notifyUpdated]) f.mockClear();
});

describe("POST /api/support-requests", () => {
  it("401 without a session — nothing is checked or written", async () => {
    s.user = null;
    expect((await post(good)).status).toBe(401);
    expect(limiter).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("400 for bad input and the database is untouched; bad input does not use up the daily allowance", async () => {
    for (const body of [{ ...good, subject: "ab" }, { ...good, body: "short" }, { ...good, category: "sales" }, { ...good, body: "x".repeat(2001) }, {}, undefined]) expect((await post(body)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    expect(insertEvent).not.toHaveBeenCalled();
  });
  it("429 over the daily limit, with a friendly message; nothing is created", async () => {
    s.limit = { allowed: false, limit: 5, count: 5 };
    const res = await post(good);
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/several requests today/);
    expect(rpc).not.toHaveBeenCalled();
    expect(notifySubmitted).not.toHaveBeenCalled();
  });
  it("the limit is per USER, 5 per 24 h, counted on successful submissions, from the seeded setting", async () => {
    await post(good);
    expect(limiter.mock.calls[0]![1]).toMatchObject({ settingKey: "rate_limit.support_requests_per_day_per_user", fallbackLimit: 5, windowMs: 86_400_000, countedEventTypes: ["support_request_submitted"], userId: "u1" });
  });
  it("201: the actor is the session user, no organization id is sent, the success is logged for the limiter, audited, and the team notified", async () => {
    const res = await post({ ...good, projectId: PROJECT, organizationId: "33333333-3333-3333-3333-333333333333" });
    expect(res.status).toBe(201);
    expect(rpc).toHaveBeenCalledWith("fn_submit_support_request", { p_actor: "u1", p_category: "project", p_subject: good.subject, p_body: good.body, p_project_id: PROJECT, p_follows_request_id: null });
    expect(JSON.stringify(rpc.mock.calls[0])).not.toContain("33333333");
    expect(insertEvent.mock.calls[0]![0]).toMatchObject({ user_id: "u1", event_type: "support_request_submitted" });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "SUPPORT_REQUEST_SUBMITTED", entityId: "req-1", actorId: "u1" });
    expect(notifySubmitted).toHaveBeenCalledWith(expect.anything(), "req-1");
  });
  it.each([
    ["that project does not belong to your organization", 403],
    ["only a member of a client organization may send a support request", 403],
    ["project not found", 404],
    ["choose the project this is about", 422],
    ["the earlier request was not found", 422],
    ["subject must be 3-120 characters", 422],
  ])("database refusal %j → %i; nothing counted, audited or notified", async (message, status) => {
    s.rpcError = message;
    const res = await post({ ...good, projectId: PROJECT });
    expect(res.status).toBe(status);
    expect(insertEvent).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
    expect(notifySubmitted).not.toHaveBeenCalled();
  });
  it("an unknown database failure is a generic 500 that leaks nothing", async () => {
    s.rpcError = 'relation "secret" does not exist';
    const res = await post(good);
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret");
  });
});

describe("PATCH /api/support-requests/:id (team)", () => {
  it("401 without a session; 403 without manage_projects and not founder-tier (recorded); the database is untouched", async () => {
    s.user = null;
    expect((await patch({ status: "resolved" })).status).toBe(401);
    s.user = { id: "u1" }; s.session = { fn_has_permission: false, fn_is_founder_or_owner: false };
    expect((await patch({ status: "resolved" })).status).toBe(403);
    expect(securityEvent.mock.calls[0]![1]).toMatchObject({ userId: "u1", eventType: "forbidden_support_handling" });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("a founder/owner without the permission key is allowed (an owner may have no role row)", async () => {
    s.session = { fn_has_permission: false, fn_is_founder_or_owner: true };
    s.rpcData = { changed: true, status: "resolved", status_changed: true };
    expect((await patch({ status: "resolved" })).status).toBe(200);
  });
  it("400 for a bad id or an empty/invalid body — nothing is called", async () => {
    expect((await patch({ status: "resolved" }, "nope")).status).toBe(400);
    for (const body of [{}, { status: "done" }, { response: "   " }, { response: "x".repeat(2001) }, { assignee: "someone" }, undefined]) expect((await patch(body)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("'me' becomes the session user; null unassigns; omitting it leaves the assignee alone", async () => {
    s.rpcData = { changed: true, status: "open", assignee_changed: true };
    await patch({ assignee: "me" });
    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_actor: "u1", p_id: ID, p_assigned_to: "u1", p_set_assignee: true, p_status: null, p_response: null });
    await patch({ assignee: null });
    expect(rpc.mock.calls[1]![1]).toMatchObject({ p_assigned_to: null, p_set_assignee: true });
    await patch({ status: "in_progress" });
    expect(rpc.mock.calls[2]![1]).toMatchObject({ p_set_assignee: false, p_status: "in_progress" });
  });
  it("a reply or status change is audited and the client is told; the reply flag is passed on", async () => {
    s.rpcData = { changed: true, status: "resolved", status_changed: true, response_changed: true };
    const res = await patch({ status: "resolved", response: "We re-sent the invoice." });
    expect((await res.json()).status).toBe("updated");
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "SUPPORT_REQUEST_UPDATED", entityId: ID, metadata: { status: "resolved", status_changed: true, response_changed: true } });
    expect(notifyUpdated).toHaveBeenCalledWith(expect.anything(), ID, { responseChanged: true });
  });
  it("assigning only is audited but does NOT notify the client", async () => {
    s.rpcData = { changed: true, status: "open", assignee_changed: true };
    await patch({ assignee: "me" });
    expect(audit).toHaveBeenCalledTimes(1);
    expect(notifyUpdated).not.toHaveBeenCalled();
  });
  it("no change: 'unchanged', no audit, no notification", async () => {
    s.rpcData = { changed: false, status: "open" };
    expect((await (await patch({ status: "open" })).json()).status).toBe("unchanged");
    expect(audit).not.toHaveBeenCalled();
    expect(notifyUpdated).not.toHaveBeenCalled();
  });
  it.each([
    ["only the team may handle support requests", 403],
    ["support request not found", 404],
    ["this request is closed", 409],
    ["requests can only be assigned to an active team member", 422],
    ["the response must be 1-2000 characters", 422],
  ])("database refusal %j → %i; no audit, no notification", async (message, status) => {
    s.rpcError = message;
    expect((await patch({ status: "resolved" })).status).toBe(status);
    expect(audit).not.toHaveBeenCalled();
    expect(notifyUpdated).not.toHaveBeenCalled();
  });
});
