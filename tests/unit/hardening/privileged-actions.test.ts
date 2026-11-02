/**
 * Phase 10 — 12_TESTING_ACCEPTANCE_SPEC.md §2.4 (Invariants 1, 2) and §2.9 (suspension),
 * exercised at the ROUTE layer (the DB layer is covered by pgTAP 01/06).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

type Rpc = Record<string, unknown>;
let sessionUser: { id: string } | null;
let userRpc: Rpc;       // answers for the caller's own (RLS-scoped) client
let adminRpc: (fn: string, args: Record<string, unknown>) => unknown;
const adminRpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
let revokeError: { message: string } | null = null;
const securityEvents: Record<string, unknown>[] = [];
const { adminAuth, audit, stepUp, grantOwner } = vi.hoisted(() => ({
  adminAuth: { updateUserById: vi.fn(async (..._a: unknown[]) => ({ error: null as unknown })), signOut: vi.fn(async (..._a: unknown[]) => ({ error: null as unknown })) },
  audit: vi.fn(async (..._a: unknown[]) => {}),
  stepUp: vi.fn(async (..._a: unknown[]) => true),
  grantOwner: vi.fn(),
}));

vi.mock("@/server/supabase/server-client", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: sessionUser } }) },
    rpc: async (fn: string) => ({ data: userRpc[fn] ?? false, error: null }),
  }),
}));
vi.mock("@/server/supabase/admin-client", () => ({
  createAdminClient: () => ({
    auth: { admin: adminAuth },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      adminRpcCalls.push({ fn, args });
      if (fn === "fn_grant_owner") return grantOwner(args);
      if (fn === "fn_revoke_user_sessions") return { data: 1, error: revokeError };
      return { data: adminRpc(fn, args), error: null };
    },
    from: (table: string) => ({
      insert: async (row: Record<string, unknown>) => { if (table === "security_events") securityEvents.push(row); return { error: null }; },
      select: () => ({ order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: { user_id: "owner-1" }, error: null }) }) }) }),
    }),
  }),
}));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: audit }));
vi.mock("@/server/auth/require-step-up", () => ({ requireStepUp: stepUp }));
vi.mock("@/server/notifications/domain-events", () => ({ notifyOwnershipTransferred: vi.fn(async () => {}) }));

import { POST as suspend } from "@/app/api/team/[userId]/suspend/route";
import { POST as transfer } from "@/app/api/system-owners/transfer/route";
import { POST as transferAlias } from "@/app/api/owner/transfer/route";

const UID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ADMIN, FOUNDER, OWNER_ID, ENGINEER, FOUNDER2] = [UID(1), UID(2), UID(3), UID(4), UID(5)];

const suspendReq = (target: string) =>
  suspend(new NextRequest(`http://localhost/api/team/${target}/suspend`, { method: "POST", headers: { "cf-connecting-ip": "203.0.113.5" } }), { params: Promise.resolve({ userId: target }) });
const transferReq = (h: typeof transfer, body: unknown) =>
  h(new NextRequest("http://localhost/api/system-owners/transfer", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.5" }, body: JSON.stringify(body) }));

beforeEach(() => {
  securityEvents.length = 0; adminRpcCalls.length = 0; revokeError = null;
  adminAuth.updateUserById.mockClear(); adminAuth.signOut.mockClear(); audit.mockClear(); grantOwner.mockReset();
  stepUp.mockReset(); stepUp.mockResolvedValue(true);
  grantOwner.mockResolvedValue({ data: null, error: null });
  sessionUser = { id: FOUNDER };
  userRpc = { fn_has_permission: true, fn_is_founder_or_owner: true };
  // target is a plain team member unless a test says otherwise
  adminRpc = () => false;
});

describe("§2.9 suspension — POST /api/team/:userId/suspend", () => {
  it("401 with no session; nothing is touched", async () => {
    sessionUser = null;
    expect((await suspendReq(ENGINEER)).status).toBe(401);
    expect(adminAuth.updateUserById).not.toHaveBeenCalled();
  });

  it("founder suspends an engineer: login banned AND every session revoked (refresh tokens, not just next login), audited", async () => {
    const res = await suspendReq(ENGINEER);
    expect(res.status).toBe(200);
    expect(adminAuth.updateUserById).toHaveBeenCalledWith(ENGINEER, expect.objectContaining({ ban_duration: expect.any(String) }));
    // F-13: sessions are revoked by user id through the DB function (auth.admin.signOut takes a JWT and
    // was a silent no-op here), and that function — not signOut — is what must have been called.
    expect(adminRpcCalls).toContainEqual({ fn: "fn_revoke_user_sessions", args: { p_user_id: ENGINEER } });
    expect(adminAuth.signOut).not.toHaveBeenCalled();
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "TEAM_MEMBER_SUSPENDED", entityId: ENGINEER }));
  });

  it("F-5: an ADMIN (holds manage_team but is not founder-tier) is refused 403 and the attempt is recorded", async () => {
    sessionUser = { id: ADMIN };
    userRpc = { fn_has_permission: true, fn_is_founder_or_owner: false };
    expect((await suspendReq(ENGINEER)).status).toBe(403);
    expect(adminAuth.updateUserById).not.toHaveBeenCalled();
    expect(adminRpcCalls.map((c) => c.fn)).not.toContain("fn_revoke_user_sessions");
    expect(securityEvents).toEqual([expect.objectContaining({ user_id: ADMIN, event_type: "forbidden_suspend_attempt", ip: "203.0.113.5" })]);
  });

  it("founder/owner is the whole gate: an owner with no manage_team permission can suspend (Phase 13 owner decision)", async () => {
    userRpc = { fn_has_permission: false, fn_is_founder_or_owner: true };
    expect((await suspendReq(ENGINEER)).status).toBe(200);
    expect(adminAuth.updateUserById).toHaveBeenCalled();
  });

  it("the admin role alone (manage_team but not founder-tier) is still refused", async () => {
    userRpc = { fn_has_permission: true, fn_is_founder_or_owner: false };
    expect((await suspendReq(ENGINEER)).status).toBe(403);
    expect(adminAuth.updateUserById).not.toHaveBeenCalled();
  });

  it("Invariant 2: a founder cannot suspend another founder (owner-only) — 403, not banned, recorded", async () => {
    adminRpc = (fn, a) => (fn === "fn_is_founder_or_owner" && a.p_user_id === FOUNDER2 ? true : false);
    expect((await suspendReq(FOUNDER2)).status).toBe(403);
    expect(adminAuth.updateUserById).not.toHaveBeenCalled();
    expect(securityEvents[0]).toMatchObject({ event_type: "forbidden_suspend_attempt", metadata: { reason: "founder_target_requires_owner" } });
  });

  it("the OWNER may suspend a founder", async () => {
    sessionUser = { id: OWNER_ID };
    adminRpc = (fn, a) => {
      if (fn === "fn_is_owner") return a.p_user_id === OWNER_ID;
      if (fn === "fn_is_founder_or_owner") return a.p_user_id === FOUNDER2;
      return false;
    };
    expect((await suspendReq(FOUNDER2)).status).toBe(200);
    expect(adminRpcCalls).toContainEqual({ fn: "fn_revoke_user_sessions", args: { p_user_id: FOUNDER2 } });
  });

  it("Invariant 1-adjacent: NO ONE can suspend the owner — not even a founder", async () => {
    adminRpc = (fn, a) => (fn === "fn_is_owner" ? a.p_user_id === OWNER_ID : fn === "fn_is_founder_or_owner");
    expect((await suspendReq(OWNER_ID)).status).toBe(403);
    expect(adminAuth.updateUserById).not.toHaveBeenCalled();
  });

  it("cannot suspend your own account", async () => {
    expect((await suspendReq(FOUNDER)).status).toBe(400);
    expect(adminAuth.updateUserById).not.toHaveBeenCalled();
  });

  it("a malformed user id is rejected before any lookup", async () => {
    expect((await suspendReq("not-a-uuid")).status).toBe(400);
  });

  it("F-13: if session revocation fails the call is NOT reported as success and is not audited as done", async () => {
    revokeError = { message: "db down" };
    const res = await suspendReq(ENGINEER);
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("db down");
    expect(audit).not.toHaveBeenCalled();
  });

  it("if the ban itself fails the session is NOT reported as suspended", async () => {
    adminAuth.updateUserById.mockResolvedValueOnce({ error: { message: "boom" } });
    const res = await suspendReq(ENGINEER);
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("boom");
  });
});

describe.each([["canonical /api/system-owners/transfer", transfer], ["alias /api/owner/transfer", transferAlias]])(
  "§2.4 ownership transfer — %s",
  (_name, handler) => {
    it("Adonis (founder, not owner) → 403, system_owners untouched, attempt captured in security_events", async () => {
      sessionUser = { id: FOUNDER };
      const res = await transferReq(handler, { newOwnerUserId: FOUNDER });
      expect(res.status).toBe(403);
      expect(grantOwner).not.toHaveBeenCalled();
      expect(stepUp).not.toHaveBeenCalled();
      expect(securityEvents).toEqual([expect.objectContaining({ user_id: FOUNDER, event_type: "forbidden_ownership_transfer_attempt", ip: "203.0.113.5" })]);
    });

    it("the 403 body does not reveal who the owner is", async () => {
      const body = JSON.stringify(await (await transferReq(handler, { newOwnerUserId: FOUNDER })).json());
      expect(body).not.toContain("owner-1");
    });

    it("401 without a session, and nothing recorded as a *forbidden* attempt", async () => {
      sessionUser = null;
      expect((await transferReq(handler, { newOwnerUserId: FOUNDER })).status).toBe(401);
      expect(securityEvents).toHaveLength(0);
    });

    it("the real owner still needs step-up; without it → 401 and no transfer", async () => {
      sessionUser = { id: "owner-1" };
      stepUp.mockResolvedValue(false);
      expect((await transferReq(handler, { newOwnerUserId: FOUNDER })).status).toBe(401);
      expect(grantOwner).not.toHaveBeenCalled();
    });

    it("the real owner with step-up transfers, with a critical-class audit event (Invariant 1)", async () => {
      sessionUser = { id: "owner-1" };
      expect((await transferReq(handler, { newOwnerUserId: FOUNDER })).status).toBe(200);
      expect(grantOwner).toHaveBeenCalledWith({ p_new_owner_user_id: FOUNDER, p_granted_by: "owner-1" });
      expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "OWNERSHIP_TRANSFERRED", retentionClass: "critical" }));
    });
  },
);
