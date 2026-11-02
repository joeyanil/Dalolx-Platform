import { beforeEach, describe, expect, it, vi } from "vitest";

const s = { user: { id: "u-session", email_confirmed_at: "2026-01-01" } as Record<string, unknown> | null, error: null as string | null };
const rpc = vi.fn(async (_fn: string, _args: Record<string, unknown>) => ({ data: s.error ? null : "conv-1", error: s.error ? { message: s.error } : null }));
vi.mock("@/server/supabase/server-client", () => ({ createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user: s.user } }) } }) }));
vi.mock("@/server/supabase/admin-client", () => ({ createAdminClient: () => ({ rpc: (fn: string, a: Record<string, unknown>) => rpc(fn, a) }) }));

import { POST } from "@/app/api/conversations/direct/route";

const OTHER = "33333333-3333-3333-3333-333333333333";
const post = (body?: unknown) => POST(new Request("http://x/api/conversations/direct", { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }) as never);

beforeEach(() => { s.user = { id: "u-session", email_confirmed_at: "2026-01-01" }; s.error = null; rpc.mockClear(); });

describe("POST /api/conversations/direct", () => {
  it("401 without a session; 403 with an unverified email — the database is never called", async () => {
    s.user = null;
    expect((await post({ otherUserId: OTHER })).status).toBe(401);
    s.user = { id: "u-session", email_confirmed_at: null };
    expect((await post({ otherUserId: OTHER })).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("400 for a bad or missing target", async () => {
    for (const body of [{ otherUserId: "nope" }, {}, undefined]) expect((await post(body)).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("201: the actor is the SESSION user — a body cannot choose who is asking", async () => {
    const res = await post({ otherUserId: OTHER, actorId: "someone-else", p_actor_id: "someone-else" });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ conversationId: "conv-1" });
    expect(rpc).toHaveBeenCalledWith("fn_start_direct_conversation", { p_other_user_id: OTHER, p_actor_id: "u-session" });
  });
  it.each([
    ["cannot start a direct conversation with yourself", 400],
    ["cannot start a conversation — one of you has blocked the other", 403],
    ["DM eligibility requires a Client and a Project Team Member sharing a project (founder decision, 2026-09-12)", 403],
  ])("refusal %j → %i, and the database wording is not echoed", async (message, status) => {
    s.error = message;
    const res = await post({ otherUserId: OTHER });
    expect(res.status).toBe(status);
    expect(JSON.stringify(await res.json())).not.toContain("founder decision");
  });
  it("an unknown database failure is a generic 500", async () => {
    s.error = 'relation "x" does not exist';
    const res = await post({ otherUserId: OTHER });
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("relation");
  });
});
