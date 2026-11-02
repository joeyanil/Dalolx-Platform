import { beforeEach, describe, expect, it, vi } from "vitest";

const s = {
  user: { id: "u1" } as { id: string } | null,
  project: { id: "p1", title: "Site" } as Record<string, unknown> | null,
  history: [] as Record<string, unknown>[],
  safe: [] as Record<string, unknown>[],
};
const adminRpc = vi.fn(async (_fn: string, _a: Record<string, unknown>) => ({ data: s.safe, error: null }));

// chainable fake: every builder method returns itself; awaiting or maybeSingle() resolves per table
const table = (name: string) => {
  const result = () => ({ data: name === "projects" ? s.project : name === "project_requirements" ? null : s.history, error: null });
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order"]) b[m] = () => b;
  b.maybeSingle = async () => result();
  b.then = (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res);
  return b;
};
vi.mock("@/server/supabase/server-client", () => ({ createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user: s.user } }) }, from: table }) }));
vi.mock("@/server/supabase/admin-client", () => ({ createAdminClient: () => ({ rpc: (fn: string, a: Record<string, unknown>) => adminRpc(fn, a) }) }));

import { GET } from "@/app/api/projects/[id]/route";
const PID = "11111111-1111-1111-1111-111111111111";
const call = () => GET(new Request(`http://x/api/projects/${PID}`) as never, { params: Promise.resolve({ id: PID }) });

beforeEach(() => { s.user = { id: "u1" }; s.project = { id: "p1", title: "Site" }; s.history = []; s.safe = []; adminRpc.mockClear(); });

describe("GET /api/projects/:id — status history", () => {
  it("401 without a session", async () => {
    s.user = null;
    expect((await call()).status).toBe(401);
  });
  it("404 when the project is not visible, and the timeline function is never called", async () => {
    s.project = null;
    expect((await call()).status).toBe(404);
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("a client (raw history is team-only, so RLS returns nothing) gets status + date from the membership-checked function — no reason, no actor", async () => {
    s.safe = [{ to_status: "submitted", created_at: "2026-10-01T00:00:00Z", reason: "LEAK", actor_id: "LEAK" }];
    const body = await (await call()).json();
    expect(adminRpc).toHaveBeenCalledWith("fn_project_timeline", { p_actor: "u1", p_project_id: PID });
    expect(body.statusHistory).toEqual([{ to_status: "submitted", created_at: "2026-10-01T00:00:00Z" }]);
    expect(JSON.stringify(body)).not.toContain("LEAK");
  });
  it("the team (RLS returns the full history) gets it as is, reasons included, without the extra function call", async () => {
    s.history = [{ from_status: null, to_status: "submitted", reason: "kickoff", created_at: "2026-10-01T00:00:00Z" }];
    const body = await (await call()).json();
    expect(body.statusHistory[0].reason).toBe("kickoff");
    expect(adminRpc).not.toHaveBeenCalled();
  });
});
