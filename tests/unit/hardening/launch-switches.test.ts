/**
 * Launch switches (src/lib/features.ts). A switch that only hides a button is not a switch: the API must refuse too (Invariant 0).
 * These tests are written so that deleting the server check, or the UI gate, turns them red (verified by the mutation sweep).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const state = { on: false, user: { id: "u1", email_confirmed_at: "2026-01-01" } as { id: string; email_confirmed_at: string } | null };
vi.mock("@/lib/features", () => ({
  FEATURES: new Proxy({}, { get: (_t, k) => (k === "messageReactions" ? state.on : false) }),
}));
const getUser = vi.fn(async () => ({ data: { user: state.user } }));
const rpc = vi.fn(async () => ({ data: true, error: null }));
vi.mock("@/server/supabase/server-client", () => ({ createServerSupabaseClient: async () => ({ auth: { getUser } }) }));
vi.mock("@/server/supabase/admin-client", () => ({ createAdminClient: () => ({ rpc }) }));

import { POST } from "@/app/api/messages/[id]/reactions/route";

const ID = "11111111-1111-1111-1111-111111111111";
const req = (body: unknown) => new Request("http://x/api", { method: "POST", body: JSON.stringify(body) }) as never;
const ctx = { params: Promise.resolve({ id: ID }) };

beforeEach(() => { state.on = false; state.user = { id: "u1", email_confirmed_at: "2026-01-01" }; getUser.mockClear(); rpc.mockClear(); });

describe("message reactions are OFF for launch (founder decision; Master Spec §23: not MVP)", () => {
  it("the shipped default really is off", async () => {
    vi.resetModules();
    vi.doUnmock("@/lib/features");
    const real = await import("@/lib/features");
    expect(real.FEATURES.messageReactions).toBe(false);
    vi.doMock("@/lib/features", () => ({ FEATURES: new Proxy({}, { get: (_t, k) => (k === "messageReactions" ? state.on : false) }) }));
  });
  it("POST returns 404 for a signed-in, verified user — and touches neither auth nor the database", async () => {
    const res = await POST(req({ emoji: "👍" }), ctx);
    expect(res.status).toBe(404);
    expect(getUser).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
  it("the 404 is identical for logged-out callers (the answer cannot be used to probe who is signed in)", async () => {
    state.user = null;
    const res = await POST(req({ emoji: "👍" }), ctx);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not found" });
  });
  it("404 even for a malformed id or body (no validation path leaks that the route exists)", async () => {
    const res = await POST(req({ nope: 1 }), { params: Promise.resolve({ id: "not-a-uuid" }) });
    expect(res.status).toBe(404);
  });
  it("switching it ON restores the real behaviour (401 logged-out, 200 + rpc when allowed) — the switch controls the route, nothing else does", async () => {
    state.on = true;
    state.user = null;
    expect((await POST(req({ emoji: "👍" }), ctx)).status).toBe(401);
    state.user = { id: "u1", email_confirmed_at: "2026-01-01" };
    const res = await POST(req({ emoji: "👍" }), ctx);
    expect(res.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("fn_toggle_reaction", { p_message_id: ID, p_actor_id: "u1", p_emoji: "👍" });
  });
});

describe("the UI honours the same switch", () => {
  const thread = readFileSync("src/components/messaging/MessageThread.tsx", "utf8");
  it("MessageThread passes onToggleReaction ONLY when the switch is on (MessageBubble hides picker and bar without it)", () => {
    expect(thread).toMatch(/onToggleReaction=\{FEATURES\.messageReactions \? /);
    expect(thread).toContain('import { FEATURES } from "@/lib/features"');
  });
  it("MessageBubble renders both the picker and the reactions bar only when a toggle handler exists", () => {
    const bubble = readFileSync("src/components/messaging/MessageBubble.tsx", "utf8");
    expect(bubble).toMatch(/\{onToggleReaction && <ReactionPicker/);
    expect(bubble).toMatch(/!hidden && onToggleReaction && \(\s*<ReactionsBar/);
  });
  it("the route checks the switch BEFORE reading auth (first statement of POST)", () => {
    const route = readFileSync("src/app/api/messages/[id]/reactions/route.ts", "utf8");
    const post = route.slice(route.indexOf("export async function POST"));
    expect(post.indexOf("FEATURES.messageReactions")).toBeGreaterThan(-1);
    expect(post.indexOf("FEATURES.messageReactions")).toBeLessThan(post.indexOf("auth.getUser"));
    expect(post.indexOf("FEATURES.messageReactions")).toBeLessThan(post.indexOf("await params"));
  });
});
