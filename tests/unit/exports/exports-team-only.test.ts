import { beforeEach, describe, expect, it, vi } from "vitest";

const s = { user: { id: "u1" } as { id: string } | null, isTeam: true };
const rows = vi.fn(async () => ({ data: [], error: null }));
vi.mock("@/server/supabase/server-client", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: s.user } }) },
    rpc: async (fn: string) => ({ data: fn === "fn_is_team" ? s.isTeam : false, error: null }),
    from: () => { const b: Record<string, unknown> = {}; for (const m of ["select", "order"]) b[m] = () => b; b.then = (r: (v: unknown) => unknown) => rows().then(r); return b; },
  }),
}));

import { GET as reportsExport } from "@/app/api/reports/export/route";
import { GET as financialExport } from "@/app/api/financial/export/route";

beforeEach(() => { s.user = { id: "u1" }; s.isTeam = true; rows.mockClear(); });

describe.each([["reports", reportsExport], ["financial", financialExport]] as const)("GET /api/%s/export", (_name, handler) => {
  it("401 without a session — no query is made", async () => {
    s.user = null;
    expect((await handler()).status).toBe(401);
    expect(rows).not.toHaveBeenCalled();
  });
  it("403 for a signed-in non-team user (a client) — no query is made", async () => {
    s.isTeam = false;
    const res = await handler();
    expect(res.status).toBe(403);
    expect(rows).not.toHaveBeenCalled();
  });
  it("200 CSV for the team", async () => {
    const res = await handler();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/csv/);
  });
});
