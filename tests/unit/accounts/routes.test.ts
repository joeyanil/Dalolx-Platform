import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ACTOR, TARGET] = [U(1), U(2)];

const s = {
  user: { id: ACTOR } as { id: string } | null,
  session: {} as Record<string, boolean>,                 // answers for the caller's own (RLS-scoped) client
  errors: {} as Record<string, string | null>,            // admin rpc name -> error message
  banError: null as string | null,
};
const calls: string[] = [];
const rpcArgs: Record<string, Record<string, unknown>> = {};
const updateUser = vi.fn(async (_id: string, attrs: Record<string, unknown>) => { calls.push(`auth:${attrs.ban_duration}`); return { error: s.banError ? { message: s.banError } : null }; });
const audit = vi.fn(async (..._a: unknown[]) => { calls.push("audit"); });
const events: Record<string, unknown>[] = [];

vi.mock("@/server/supabase/server-client", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: s.user } }) },
    rpc: async (fn: string) => ({ data: s.session[fn] ?? false, error: null }),
  }),
}));
vi.mock("@/server/supabase/admin-client", () => ({
  createAdminClient: () => ({
    auth: { admin: { updateUserById: updateUser } },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push(fn); rpcArgs[fn] = args;
      const message = s.errors[fn];
      return { data: null, error: message ? { message } : null };
    },
    from: (table: string) => ({ insert: async (row: Record<string, unknown>) => { if (table === "security_events") { events.push(row); calls.push(`event:${row.event_type}`); } return { error: null }; } }),
  }),
}));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: (...a: unknown[]) => audit(...a) }));

import { POST as clientSuspend } from "@/app/api/clients/[userId]/suspend/route";
import { POST as clientReinstate } from "@/app/api/clients/[userId]/reinstate/route";
import { POST as teamReinstate } from "@/app/api/team/[userId]/reinstate/route";

const req = (path: string, body?: unknown) => new NextRequest(`http://localhost${path}`, { method: "POST", headers: { "cf-connecting-ip": "203.0.113.9", "content-type": "application/json" }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
const call = (h: typeof clientSuspend, kind: "clients" | "team", action: string, body?: unknown, id = TARGET) =>
  h(req(`/api/${kind}/${id}/${action}`, body), { params: Promise.resolve({ userId: id }) });

beforeEach(() => {
  s.user = { id: ACTOR }; s.session = { fn_is_founder_or_owner: true, fn_has_permission: true }; s.errors = {}; s.banError = null;
  calls.length = 0; events.length = 0; audit.mockClear(); updateUser.mockClear();
  for (const k of Object.keys(rpcArgs)) delete rpcArgs[k];
});

describe("POST /api/clients/:userId/suspend", () => {
  it("400 for a bad id and 401 without a session — nothing is touched", async () => {
    expect((await call(clientSuspend, "clients", "suspend", undefined, "nope")).status).toBe(400);
    s.user = null;
    expect((await call(clientSuspend, "clients", "suspend")).status).toBe(401);
    expect(calls).toEqual([]);
  });
  it("403 when the caller is not founder-tier (the admin role alone is not enough); recorded; no ban", async () => {
    s.session = { fn_is_founder_or_owner: false, fn_has_permission: true };
    const res = await call(clientSuspend, "clients", "suspend");
    expect(res.status).toBe(403);
    expect(events).toEqual([expect.objectContaining({ user_id: ACTOR, event_type: "forbidden_suspend_attempt", ip: "203.0.113.9" })]);
    expect(updateUser).not.toHaveBeenCalled();
    expect(calls).not.toContain("fn_check_account_action");
  });
  it("200: checks first, then bans, revokes sessions, sets the flag LAST, records the event and audits with the reason", async () => {
    const res = await call(clientSuspend, "clients", "suspend", { reason: "  unpaid invoice  " });
    expect(res.status).toBe(200);
    expect(calls).toEqual(["fn_check_account_action", "auth:87600h", "fn_revoke_user_sessions", "fn_suspend_account", "event:account_suspended", "audit"]);
    expect(rpcArgs.fn_check_account_action).toEqual({ p_actor: ACTOR, p_target: TARGET, p_kind: "client", p_action: "suspend" });
    expect(rpcArgs.fn_revoke_user_sessions).toEqual({ p_user_id: TARGET });
    expect(rpcArgs.fn_suspend_account).toEqual({ p_actor: ACTOR, p_target: TARGET, p_kind: "client", p_reason: "unpaid invoice" });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "CLIENT_ACCOUNT_SUSPENDED", entityId: TARGET, actorId: ACTOR, metadata: { reason: "unpaid invoice" } });
  });
  it("works without a body (no reason)", async () => {
    expect((await call(clientSuspend, "clients", "suspend")).status).toBe(200);
    expect(rpcArgs.fn_suspend_account?.p_reason).toBeNull();
  });
  it("a bad body is a 400 and nothing is banned: reason too long, wrong type, broken JSON", async () => {
    for (const body of [{ reason: "x".repeat(501) }, { reason: 5 }, "{not json"]) {
      expect((await call(clientSuspend, "clients", "suspend", body)).status).toBe(400);
    }
    expect(updateUser).not.toHaveBeenCalled();
  });
  it.each([
    ["this account is already suspended", 409],
    ["this account was deleted", 409],
    ["account not found", 404],
    ["you cannot suspend or reinstate your own account", 400],
    ["the owner account cannot be suspended", 403],
    ["only a founder or the owner may suspend or reinstate accounts", 403],
    ["this is a team account, not a client account", 403],
  ])("the database refuses with %j → %i, and the account is NOT banned, no sessions revoked, no audit", async (message, status) => {
    s.errors.fn_check_account_action = message;
    const res = await call(clientSuspend, "clients", "suspend");
    expect(res.status).toBe(status);
    expect(JSON.stringify(await res.json())).not.toContain("fn_check");
    expect(updateUser).not.toHaveBeenCalled();
    expect(calls).not.toContain("fn_revoke_user_sessions");
    expect(calls).not.toContain("audit");
  });
  it("probing refusals (team target, owner, not founder-tier) are recorded as security events; plain conflicts are not", async () => {
    s.errors.fn_check_account_action = "this is a team account, not a client account";
    await call(clientSuspend, "clients", "suspend");
    expect(events).toHaveLength(1);
    events.length = 0;
    s.errors.fn_check_account_action = "this account is already suspended";
    await call(clientSuspend, "clients", "suspend");
    expect(events).toHaveLength(0);
  });
  it("if the ban fails: 500, no revoke, no flag, no audit", async () => {
    s.banError = "boom";
    const res = await call(clientSuspend, "clients", "suspend");
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("boom");
    expect(calls).not.toContain("fn_revoke_user_sessions");
    expect(calls).not.toContain("fn_suspend_account");
    expect(audit).not.toHaveBeenCalled();
  });
  it("if session revocation fails: 500 'retry', the flag is NOT set and nothing is audited as done", async () => {
    s.errors.fn_revoke_user_sessions = "db down";
    const res = await call(clientSuspend, "clients", "suspend");
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("db down");
    expect(calls).not.toContain("fn_suspend_account");
    expect(audit).not.toHaveBeenCalled();
  });
  it("if the flag fails after the ban: 500 'retry', not audited; if someone else flagged it first: 409", async () => {
    s.errors.fn_suspend_account = "connection lost";
    expect((await call(clientSuspend, "clients", "suspend")).status).toBe(500);
    expect(audit).not.toHaveBeenCalled();
    s.errors.fn_suspend_account = "this account is already suspended";
    expect((await call(clientSuspend, "clients", "suspend")).status).toBe(409);
  });
});

describe("POST /api/clients/:userId/reinstate", () => {
  it("400 / 401 / 403 (not founder-tier, recorded) — nothing is touched", async () => {
    expect((await call(clientReinstate, "clients", "reinstate", undefined, "nope")).status).toBe(400);
    s.user = null;
    expect((await call(clientReinstate, "clients", "reinstate")).status).toBe(401);
    s.user = { id: ACTOR }; s.session = { fn_is_founder_or_owner: false };
    expect((await call(clientReinstate, "clients", "reinstate")).status).toBe(403);
    expect(events).toEqual([expect.objectContaining({ event_type: "forbidden_reinstate_attempt" })]);
    expect(updateUser).not.toHaveBeenCalled();
  });
  it("200: checks, lifts the ban, THEN clears the flag, records the event and audits", async () => {
    const res = await call(clientReinstate, "clients", "reinstate");
    expect(res.status).toBe(200);
    expect(calls).toEqual(["fn_check_account_action", "auth:none", "fn_reinstate_account", "event:account_reinstated", "audit"]);
    expect(rpcArgs.fn_check_account_action).toMatchObject({ p_kind: "client", p_action: "reinstate" });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "CLIENT_ACCOUNT_REINSTATED", entityId: TARGET });
  });
  it.each([["this account is not suspended", 409], ["this account was deleted", 409], ["account not found", 404], ["this is a team account, not a client account", 403]])(
    "the database refuses with %j → %i and the ban is NOT lifted", async (message, status) => {
      s.errors.fn_check_account_action = message;
      expect((await call(clientReinstate, "clients", "reinstate")).status).toBe(status);
      expect(updateUser).not.toHaveBeenCalled();
      expect(calls).not.toContain("fn_reinstate_account");
      expect(audit).not.toHaveBeenCalled();
    });
  it("if the unban fails the flag stays; if the flag fails after the unban the call can be retried (500, not audited)", async () => {
    s.banError = "boom";
    expect((await call(clientReinstate, "clients", "reinstate")).status).toBe(500);
    expect(calls).not.toContain("fn_reinstate_account");
    s.banError = null; calls.length = 0;
    s.errors.fn_reinstate_account = "connection lost";
    const res = await call(clientReinstate, "clients", "reinstate");
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).toContain("retry");
    expect(audit).not.toHaveBeenCalled();
  });
});

describe("POST /api/team/:userId/reinstate", () => {
  it("founder/owner is the whole gate — an admin with only manage_team is refused and recorded", async () => {
    s.session = { fn_is_founder_or_owner: false, fn_has_permission: true };
    expect((await call(teamReinstate, "team", "reinstate")).status).toBe(403);
    expect(events).toEqual([expect.objectContaining({ event_type: "forbidden_reinstate_attempt" })]);
    expect(updateUser).not.toHaveBeenCalled();
  });
  it("an owner with no manage_team permission (no role row) is allowed", async () => {
    s.session = { fn_is_founder_or_owner: true, fn_has_permission: false };
    expect((await call(teamReinstate, "team", "reinstate")).status).toBe(200);
  });
  it("200 for a founder: kind 'team', audited as TEAM_MEMBER_REINSTATED", async () => {
    expect((await call(teamReinstate, "team", "reinstate")).status).toBe(200);
    expect(rpcArgs.fn_check_account_action).toMatchObject({ p_kind: "team", p_action: "reinstate" });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "TEAM_MEMBER_REINSTATED" });
  });
  it("reinstating a founder as a non-owner is refused by the database (403), the ban stays", async () => {
    s.errors.fn_check_account_action = "only the owner may act on a founder account";
    expect((await call(teamReinstate, "team", "reinstate")).status).toBe(403);
    expect(updateUser).not.toHaveBeenCalled();
  });
  it("401 without a session, 400 for a bad id", async () => {
    s.user = null;
    expect((await call(teamReinstate, "team", "reinstate")).status).toBe(401);
    s.user = { id: ACTOR };
    expect((await call(teamReinstate, "team", "reinstate", undefined, "nope")).status).toBe(400);
  });
});
