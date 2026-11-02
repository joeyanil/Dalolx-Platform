/**
 * Phase 10 — 12_TESTING_ACCEPTANCE_SPEC.md §2.10 (route layer; the anonymization itself is pgTAP 26,
 * session revocation pgTAP 27).
 *   Given a client requests account deletion
 *   Then personal data is anonymized, retained records are untouched, the account can never log in again,
 *   and the request itself is captured in the audit trail.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { calls, state } = vi.hoisted(() => ({
  calls: [] as string[],
  state: {
    user: { id: "client-1" } as { id: string } | null,
    isTeam: false,
    stepUp: true,
    auditThrows: false,
    fail: null as string | null, // stage that should return an error
  },
}));
const events: Record<string, unknown>[] = [];
const rpcArgs: Record<string, unknown>[] = [];
const updateArgs: Record<string, unknown>[] = [];

vi.mock("@/server/supabase/server-client", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    rpc: async (fn: string) => ({ data: fn === "fn_is_team" ? state.isTeam : false, error: null }),
  }),
}));
vi.mock("@/server/supabase/admin-client", () => ({
  createAdminClient: () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push(fn); rpcArgs.push(args);
      const stage = fn === "fn_anonymize_client_account" ? "anonymize" : "revoke";
      return { data: 1, error: state.fail === stage ? { message: `secret db detail ${stage}` } : null };
    },
    auth: {
      admin: {
        updateUserById: async (id: string, attrs: Record<string, unknown>) => {
          const stage = "ban_duration" in attrs ? "ban" : "scrub";
          calls.push(stage); updateArgs.push({ id, ...attrs });
          return { error: state.fail === stage ? { message: `secret auth detail ${stage}` } : null };
        },
      },
    },
    from: () => ({ insert: async (row: Record<string, unknown>) => { events.push(row); return { error: null }; } }),
  }),
}));
vi.mock("@/server/auth/require-step-up", () => ({ requireStepUp: async () => state.stepUp }));
vi.mock("@/server/audit/log", () => ({
  writeAuditEvent: async (e: Record<string, unknown>) => {
    if (state.auditThrows) throw new Error("audit store down");
    calls.push("audit"); events.push({ audit: e });
  },
}));

import { POST } from "@/app/api/account/deletion-request/route";

const call = (body: unknown = { confirm: true }) =>
  POST(new NextRequest("http://localhost/api/account/deletion-request", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9" },
    body: JSON.stringify(body),
  }));

beforeEach(() => {
  calls.length = 0; events.length = 0; rpcArgs.length = 0; updateArgs.length = 0;
  Object.assign(state, { user: { id: "client-1" }, isTeam: false, stepUp: true, auditThrows: false, fail: null });
});

describe("§2.10 account deletion request", () => {
  it("happy path: audit → anonymize → revoke sessions → scrub identity → ban LAST; 200", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(calls).toEqual(["audit", "fn_anonymize_client_account", "fn_revoke_user_sessions", "scrub", "ban"]);
  });

  it("the REQUEST is in the audit trail, security-class, attributed to the user, before anything changes", async () => {
    await call();
    expect(events[0]).toEqual({ audit: expect.objectContaining({
      actorId: "client-1", action: "ACCOUNT_DELETION_REQUESTED", entityType: "profiles", entityId: "client-1", retentionClass: "security",
    }) });
    expect(calls[0]).toBe("audit");
  });

  it("the real email/name are scrubbed from the Auth identity, and the login ban is long-lived", async () => {
    await call();
    const scrub = updateArgs.find((a) => "email" in a)!;
    expect(scrub.email).toBe("deleted-client-1@deleted.invalid");
    expect(scrub.user_metadata).toEqual({ full_name: null, phone: null, avatar_url: null });
    expect(updateArgs.find((a) => "ban_duration" in a)).toMatchObject({ id: "client-1", ban_duration: expect.stringMatching(/^\d{5,}h$/) });
  });

  it("acts on the SESSION user only — a victim id in the body is ignored", async () => {
    await call({ confirm: true, userId: "victim-9", user_id: "victim-9", p_user_id: "victim-9" });
    for (const a of rpcArgs) expect(a.p_user_id).toBe("client-1");
    for (const a of updateArgs) expect(a.id).toBe("client-1");
    expect(JSON.stringify([rpcArgs, updateArgs])).not.toContain("victim-9");
  });

  it("401 without a session; nothing runs", async () => {
    state.user = null;
    expect((await call()).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it("400 without an explicit confirm:true (no accidental one-click deletion); nothing runs", async () => {
    for (const body of [{}, { confirm: false }, { confirm: "true" }, null]) expect((await call(body)).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it("a TEAM account is refused (403): not self-service; attempt recorded; nothing changes", async () => {
    state.isTeam = true;
    expect((await call()).status).toBe(403);
    expect(calls).toEqual([]);
    expect(events).toEqual([expect.objectContaining({ user_id: "client-1", event_type: "forbidden_account_deletion_attempt", ip: "203.0.113.9" })]);
  });

  it("without recent re-authentication → 401; nothing is audited or changed (04 §6)", async () => {
    state.stepUp = false;
    expect((await call()).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it("if the audit write fails, NOTHING destructive has run (no unrecorded deletion)", async () => {
    state.auditThrows = true;
    await expect(call()).rejects.toThrow("audit store down");
    expect(calls).toEqual([]);
  });
});

describe("failure-safety: the irreversible ban only happens after every earlier step succeeded", () => {
  it.each([
    ["anonymize", ["audit", "fn_anonymize_client_account"]],
    ["revoke", ["audit", "fn_anonymize_client_account", "fn_revoke_user_sessions"]],
    ["scrub", ["audit", "fn_anonymize_client_account", "fn_revoke_user_sessions", "scrub"]],
  ])("a failure at %s → 500 'retry', the ban is NOT applied, raw error not leaked", async (stage, expectedCalls) => {
    state.fail = stage;
    const res = await call();
    expect(res.status).toBe(500);
    expect(calls).toEqual(expectedCalls);
    expect(calls).not.toContain("ban");
    const text = JSON.stringify(await res.json());
    expect(text).toContain("retry");
    expect(text).not.toContain("secret");
  });

  it("a failure at the final ban → 500, not reported as deleted", async () => {
    state.fail = "ban";
    const res = await call();
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("deleted\"");
  });

  it("a retry after a mid-way failure completes (the user could still sign in because the ban never landed)", async () => {
    state.fail = "scrub";
    expect((await call()).status).toBe(500);
    state.fail = null; calls.length = 0;
    expect((await call()).status).toBe(200);
    expect(calls.at(-1)).toBe("ban");
  });
});
