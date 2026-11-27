import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { user: null as null | { id: string; email: string; email_confirmed_at: string | null }, existing: null as null | { organization_id: string }, memberError: false, deletes: [] as string[], inserts: [] as Array<[string, unknown]> };

vi.mock("@/server/supabase/server-client", () => ({ createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) } }) }));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: vi.fn(async () => undefined) }));
vi.mock("@/server/supabase/admin-client", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select: () => ({ eq: () => ({ limit: () => ({ maybeSingle: async () => ({ data: state.existing }) }), maybeSingle: async () => ({ data: { full_name: "Test Person" } }) }) }),
      insert: (row: unknown) => { state.inserts.push([table, row]); return { select: () => ({ single: async () => ({ data: { id: "org-new" }, error: null }) }), then: (r: (v: { error: unknown }) => void) => r({ error: table === "organization_members" && state.memberError ? new Error("x") : null }) }; },
      delete: () => ({ eq: async (_c: string, id: string) => { state.deletes.push(id); return {}; } }),
    }),
  }),
}));

import { POST } from "@/app/api/organizations/route";
const call = (body: unknown) => POST(new Request("http://x/api/organizations", { method: "POST", body: JSON.stringify(body) }) as never);

beforeEach(() => { state.user = { id: "u1", email: "a@b.com", email_confirmed_at: "2026-01-01" }; state.existing = null; state.memberError = false; state.deletes = []; state.inserts = []; });

describe("POST /api/organizations", () => {
  it("401 without a session", async () => { state.user = null; expect((await call({ name: "Acme" })).status).toBe(401); });
  it("403 for an unverified email", async () => { state.user!.email_confirmed_at = null; expect((await call({ name: "Acme" })).status).toBe(403); });
  it("400 for an empty or oversized name", async () => { expect((await call({ name: "   " })).status).toBe(400); expect((await call({ name: "x".repeat(201) })).status).toBe(400); expect((await call({})).status).toBe(400); });
  it("creates the organization and makes the caller its org_admin", async () => {
    const res = await call({ name: "  Acme Ltd " });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ organizationId: "org-new", created: true });
    expect(state.inserts).toContainEqual(["organizations", { name: "Acme Ltd", kind: "client" }]);
    expect(state.inserts).toContainEqual(["organization_members", { organization_id: "org-new", user_id: "u1", org_role: "org_admin" }]);
  });
  it("is idempotent: an account that already has an organization gets it back and nothing is created", async () => {
    state.existing = { organization_id: "org-old" };
    const res = await call({ name: "Acme" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ organizationId: "org-old", created: false });
    expect(state.inserts).toHaveLength(0);
  });
  it("rolls the organization back if the membership cannot be created (no orphan org)", async () => {
    state.memberError = true;
    expect((await call({ name: "Acme" })).status).toBe(500);
    expect(state.deletes).toEqual(["org-new"]);
  });
});
