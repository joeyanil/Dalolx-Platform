/**
 * Phase 10 (F-15 / Invariant 13): POST /api/quotes replaces a project's milestones wholesale. That is only
 * legitimate before a quote is accepted. The route must refuse with 409 BEFORE writing anything (the DB
 * trigger, migration 0043, is the backstop — tested in pgTAP 28).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { writes, state } = vi.hoisted(() => ({
  writes: [] as string[],
  state: { locked: false, lockError: false, canManage: true },
}));

vi.mock("@/server/supabase/server-client", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "mgr-1" } } }) },
    rpc: async () => ({ data: state.canManage, error: null }),
  }),
}));

vi.mock("@/server/supabase/admin-client", () => {
  const chain = (table: string) => {
    const api: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order", "limit"]) api[m] = () => api;
    api.maybeSingle = async () => ({ data: { id: "quote-1" } });
    api.single = async () => ({ data: { id: "row-1" }, error: null });
    api.insert = (...a: unknown[]) => { void a; writes.push(`insert:${table}`); return Object.assign(Promise.resolve({ error: null }), api); };
    api.delete = () => { writes.push(`delete:${table}`); return api; };
    api.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: [{ version_number: 1 }], error: null }).then(res);
    return api;
  };
  return {
    createAdminClient: () => ({
      from: (t: string) => chain(t),
      rpc: async (fn: string) => ({ data: fn === "fn_project_scope_locked" ? state.locked : null, error: state.lockError ? { message: "db down" } : null }),
    }),
  };
});
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: vi.fn(async () => {}) }));

import { POST } from "@/app/api/quotes/route";

const body = (extra: object = {}) => ({
  projectId: "11111111-1111-4111-8111-111111111111",
  currency: "USD",
  depositPercent: 50,
  items: [{ description: "Build", amount: 1000 }],
  ...extra,
});
const call = (b: unknown) =>
  POST(new NextRequest("http://localhost/api/quotes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }));

beforeEach(() => { writes.length = 0; Object.assign(state, { locked: false, lockError: false, canManage: true }); });

describe("POST /api/quotes — accepted scope is locked", () => {
  const withMilestones = body({ milestones: [{ title: "M1", amount: 250 }, { title: "M2", amount: 250 }] });

  it("project scope locked + milestones supplied → 409 and NOTHING is written (no quote version, no wipe)", async () => {
    state.locked = true;
    const res = await call(withMilestones);
    expect(res.status).toBe(409);
    expect(writes).toEqual([]);
    expect(JSON.stringify(await res.json())).toContain("change request");
  });

  it("not locked + milestones → proceeds (draft re-submission still replaces the set)", async () => {
    const res = await call(withMilestones);
    expect(res.status).toBe(201);
    expect(writes).toContain("delete:milestones");
    expect(writes).toContain("insert:milestones");
  });

  it("locked but NO milestones in the request → a new quote version is still allowed (Invariant 9: change = new linked version) and milestones are never touched", async () => {
    state.locked = true;
    const res = await call(body());
    expect(res.status).toBe(201);
    expect(writes).not.toContain("delete:milestones");
    expect(writes).not.toContain("insert:milestones");
  });

  it("cannot verify the lock (db error) → fails CLOSED with 500, nothing written", async () => {
    state.lockError = true;
    const res = await call(withMilestones);
    expect(res.status).toBe(500);
    expect(writes).toEqual([]);
  });

  it("a caller without manage_quotes_contracts is refused before the lock is even consulted", async () => {
    state.canManage = false;
    expect((await call(withMilestones)).status).toBe(403);
    expect(writes).toEqual([]);
  });
});
