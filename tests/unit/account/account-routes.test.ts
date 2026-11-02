import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({
  user: { id: "u1", email: "u1@example.com" } as { id: string; email?: string } | null,
  signIn: { error: null as unknown },
  signOutOthers: { error: null as unknown },
  profileUpdate: { data: [{ id: "u1" }] as unknown[] | null, error: null as unknown },
  adminRpc: { error: null as null | { message: string } },
  updateUser: { error: null as unknown },
  rate: { allowed: true },
  updates: [] as Record<string, unknown>[],
  inserts: [] as Record<string, unknown>[],
}));
const audit = vi.fn(async (..._a: unknown[]) => {});
const notifyChanged = vi.fn(async (..._a: unknown[]) => {});
const adminRpcSpy = vi.fn(async (_n: string, _a?: unknown) => s.adminRpc);
const updateUserById = vi.fn(async (..._a: unknown[]) => s.updateUser);
const signInWithPassword = vi.fn(async (..._a: unknown[]) => s.signIn);
const signOut = vi.fn(async (..._a: unknown[]) => s.signOutOthers);

vi.mock("@/server/supabase/server-client", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: s.user } }), signInWithPassword, signOut },
    from: () => ({ update: (patch: Record<string, unknown>) => { s.updates.push(patch); return { eq: () => ({ select: async () => s.profileUpdate }) }; } }),
  }),
}));
vi.mock("@/server/supabase/admin-client", () => ({
  createAdminClient: () => ({
    rpc: adminRpcSpy, auth: { admin: { updateUserById } },
    from: () => ({ insert: async (row: Record<string, unknown>) => { s.inserts.push(row); return { error: null }; } }),
  }),
}));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: (...a: unknown[]) => audit(...a) }));
vi.mock("@/server/rate-limit/limiter", () => ({ checkRateLimit: async () => s.rate }));
vi.mock("@/server/rate-limit/client-ip", () => ({ getClientIp: () => "203.0.113.5" }));
vi.mock("@/server/notifications/domain-events", () => ({ notifyPasswordChanged: (...a: unknown[]) => notifyChanged(...a) }));

import { PATCH as patchProfile } from "@/app/api/profile/route";
import { PATCH as patchOrg } from "@/app/api/organizations/[id]/route";
import { POST as changePassword } from "@/app/api/auth/change-password/route";

const req = (body: unknown) => new Request("http://x/api", { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }) as never;
const ORG = "22222222-2222-2222-2222-222222222222";
const ctx = (id = ORG) => ({ params: Promise.resolve({ id }) });
beforeEach(() => {
  s.user = { id: "u1", email: "u1@example.com" }; s.signIn = { error: null }; s.signOutOthers = { error: null };
  s.profileUpdate = { data: [{ id: "u1" }], error: null }; s.adminRpc = { error: null }; s.updateUser = { error: null }; s.rate = { allowed: true };
  s.updates = []; s.inserts = [];
  [audit, notifyChanged, adminRpcSpy, updateUserById, signInWithPassword, signOut].forEach((m) => m.mockClear());
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("PATCH /api/profile", () => {
  it("401 without a session", async () => { s.user = null; expect((await patchProfile(req({ fullName: "A" }))).status).toBe(401); });
  it("400 for empty or malformed bodies", async () => {
    for (const b of [{}, null, { fullName: "" }, { phone: "abc<script>" }, { locale: "english" }, { fullName: "x".repeat(201) }]) expect((await patchProfile(req(b))).status).toBe(400);
    expect(s.updates).toHaveLength(0);
  });
  it("writes only the supplied fields, maps '' to null, and never accepts an id or role from the body", async () => {
    const res = await patchProfile(req({ fullName: "New Name", displayName: "", phone: "+20 100 123", id: "someone-else", role: "founder" }));
    expect(res.status).toBe(200);
    expect(s.updates[0]).toMatchObject({ full_name: "New Name", display_name: null, phone: "+20 100 123" });
    expect(s.updates[0]).not.toHaveProperty("id");
    expect(s.updates[0]).not.toHaveProperty("role");
    expect(s.updates[0]).not.toHaveProperty("locale");
  });
  it("404 when RLS hid the row (updated nothing)", async () => {
    s.profileUpdate = { data: [], error: null };
    expect((await patchProfile(req({ fullName: "A" }))).status).toBe(404);
  });
});

describe("PATCH /api/organizations/:id", () => {
  it("401 / 400 before touching the database", async () => {
    s.user = null; expect((await patchOrg(req({ name: "A" }), ctx())).status).toBe(401);
    s.user = { id: "u1" }; expect((await patchOrg(req({ name: "A" }), ctx("nope"))).status).toBe(400);
    expect((await patchOrg(req({}), ctx())).status).toBe(400);
    expect((await patchOrg(req({ preferredCurrency: "dollars" }), ctx())).status).toBe(400);
    expect(adminRpcSpy).not.toHaveBeenCalled();
  });
  it("relays to the authorising function as the SESSION user, normalising currency, and audits it", async () => {
    const res = await patchOrg(req({ name: " Acme ", preferredCurrency: "usd", country: "" }), ctx());
    expect(res.status).toBe(200);
    expect(adminRpcSpy).toHaveBeenCalledWith("fn_update_organization_profile", { p_actor_id: "u1", p_organization_id: ORG, p_name: "Acme", p_country: "", p_currency: "USD", p_language: null });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "ORGANIZATION_PROFILE_UPDATED", entityId: ORG, actorId: "u1" });
  });
  it("maps the database's refusal to 403 / 404 without leaking its message, and writes no audit entry", async () => {
    s.adminRpc = { error: { message: "only an org_admin of this organization, or a team member, may edit its profile" } };
    const r1 = await patchOrg(req({ name: "A" }), ctx());
    expect(r1.status).toBe(403);
    expect(JSON.stringify(await r1.json())).not.toContain("org_admin");
    s.adminRpc = { error: { message: "organization not found" } };
    expect((await patchOrg(req({ name: "A" }), ctx())).status).toBe(404);
    expect(audit).not.toHaveBeenCalled();
  });
});

describe("POST /api/auth/change-password", () => {
  const good = { currentPassword: "Old-Passw0rd-123", newPassword: "New-Passw0rd-456" };

  it("rejects weak, unchanged or malformed new passwords with 400, before any password check", async () => {
    for (const b of [{ currentPassword: "x", newPassword: "short" }, { currentPassword: "x", newPassword: "alllowercase1234" }, { currentPassword: "x", newPassword: "NoDigitsHereAbc" },
      { currentPassword: "Same-Passw0rd-123", newPassword: "Same-Passw0rd-123" }, {}, null]) {
      expect((await changePassword(req(b))).status).toBe(400);
    }
    expect(signInWithPassword).not.toHaveBeenCalled();
    expect(updateUserById).not.toHaveBeenCalled();
  });
  it("401 without a session", async () => { s.user = null; expect((await changePassword(req(good))).status).toBe(401); });
  it("429 when the per-account attempt budget is spent (it is a password oracle), and checks nothing", async () => {
    s.rate = { allowed: false };
    expect((await changePassword(req(good))).status).toBe(429);
    expect(signInWithPassword).not.toHaveBeenCalled();
  });
  it("a WRONG current password: 401, recorded as a failure, and the password is NOT changed", async () => {
    s.signIn = { error: { message: "Invalid login credentials" } };
    const res = await changePassword(req(good));
    expect(res.status).toBe(401);
    expect(s.inserts[0]).toMatchObject({ user_id: "u1", event_type: "password_change_failure" });
    expect(updateUserById).not.toHaveBeenCalled();
    expect(notifyChanged).not.toHaveBeenCalled();
  });
  it("success: verifies the old password for THIS user's email, sets the new one, signs out the other sessions, audits, notifies", async () => {
    const res = await changePassword(req(good));
    expect(res.status).toBe(200);
    expect(signInWithPassword).toHaveBeenCalledWith({ email: "u1@example.com", password: good.currentPassword });
    expect(updateUserById).toHaveBeenCalledWith("u1", { password: good.newPassword });
    expect(signOut).toHaveBeenCalledWith({ scope: "others" });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "PASSWORD_CHANGED", retentionClass: "security" });
    expect(notifyChanged).toHaveBeenCalledWith(expect.anything(), "u1");
    expect(s.inserts.some((r) => r.event_type === "password_changed")).toBe(true);
  });
  it("never echoes either password back", async () => {
    const res = await changePassword(req(good));
    const text = JSON.stringify(await res.json());
    expect(text).not.toContain(good.newPassword);
    expect(text).not.toContain(good.currentPassword);
  });
  it("if the provider refuses the update: 500 and no 'changed' notice or audit entry", async () => {
    s.updateUser = { error: { message: "boom" } };
    expect((await changePassword(req(good))).status).toBe(500);
    expect(notifyChanged).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });
  it("if other sessions cannot be revoked the change still succeeds, reports it, and logs loudly", async () => {
    s.signOutOthers = { error: { message: "nope" } };
    const res = await changePassword(req(good));
    expect(res.status).toBe(200);
    expect((await res.json()).otherSessionsRevoked).toBe(false);
    expect(console.error).toHaveBeenCalled();
  });
});
