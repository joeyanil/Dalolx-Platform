/**
 * Invariant 16 — "Messages within a conversation have a deterministic, gap-tolerant order for rendering,
 * independent of realtime delivery order. The server-assigned created_at is authoritative."
 * (Phase 10, F-16: ties had no tiebreaker, so arrival order decided display order; the pagination cursor
 * was strict, so a boundary between two same-timestamp messages lost the older one.)
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createFakeSupabase } from "../../mocks/fake-supabase";

let fake = createFakeSupabase({});
vi.mock("@/server/supabase/server-client", () => ({ createServerSupabaseClient: async () => fake.client }));

import { compareMessages, mergeById } from "@/hooks/useConversation";
import { GET } from "@/app/api/conversations/[id]/messages/route";

const m = (id: string, created_at: string) => ({ id, created_at }) as never;

describe("client display order", () => {
  const T = "2026-10-03T03:02:37.875185+00:00";
  it("equal timestamps are ordered by id, whichever message ARRIVED first", () => {
    const a = m("aaa", T), b = m("bbb", T), c = m("ccc", T);
    const ids = (arr: unknown[]) => (arr as { id: string }[]).map((x) => x.id);
    expect(ids(mergeById([], [c, a, b]))).toEqual(["aaa", "bbb", "ccc"]);
    expect(ids(mergeById([], [b, c, a]))).toEqual(["aaa", "bbb", "ccc"]);
    // arriving one at a time over realtime, in the worst order
    let state: ReturnType<typeof mergeById> = [];
    for (const x of [c, b, a]) state = mergeById(state, [x]);
    expect(ids(state)).toEqual(["aaa", "bbb", "ccc"]);
  });

  it("realtime delivery order never beats server created_at", () => {
    const early = m("z1", "2026-10-03T03:00:00.100000+00:00");
    const mid = m("a2", "2026-10-03T03:00:00.200000+00:00");
    const late = m("m3", "2026-10-03T03:00:00.300000+00:00");
    const out = mergeById(mergeById([], [late]), [early, mid]) as unknown as { id: string }[];
    expect(out.map((x) => x.id)).toEqual(["z1", "a2", "m3"]);
  });

  it("Postgres trims trailing zeros in the fraction — a shorter fraction still sorts as the EARLIER time", () => {
    expect(compareMessages({ id: "a", created_at: "2026-10-03T03:02:37.8751+00:00" }, { id: "b", created_at: "2026-10-03T03:02:37.875185+00:00" })).toBeLessThan(0);
    expect(compareMessages({ id: "a", created_at: "2026-10-03T03:02:37.87+00:00" }, { id: "b", created_at: "2026-10-03T03:02:37.875+00:00" })).toBeLessThan(0);
  });

  it("a re-fetched boundary row (inclusive cursor) is de-duplicated, not shown twice", () => {
    const boundary = m("b1", T);
    const out = mergeById(mergeById([], [boundary, m("b2", "2026-10-03T03:02:38.000000+00:00")]), [boundary]);
    expect(out).toHaveLength(2);
  });
});

describe("GET /api/conversations/:id/messages — server query shape", () => {
  beforeEach(() => { fake = createFakeSupabase({ messages: { data: [], error: null } }, { user: { id: "u1" } }); });
  const call = (qs: string) =>
    GET(new NextRequest(`http://localhost/api/conversations/11111111-1111-4111-8111-111111111111/messages${qs}`), { params: Promise.resolve({ id: "11111111-1111-4111-8111-111111111111" }) });
  const calls = () => fake.calls;

  it("orders by created_at DESC then id DESC (total order)", async () => {
    await call("?limit=50");
    const orders = calls().filter((c) => c.method === "order").map((c) => c.args[0]);
    expect(orders).toEqual(["created_at", "id"]);
  });

  it("F-17: the cursor the server ITSELF returns (Postgres '+00:00' form) is accepted when sent back — paging works", async () => {
    const res = await call("?before=2026-10-03T03:02:37.875185%2B00:00&limit=50");
    expect(res.status).toBe(200);
  });

  it("garbage cursors are still rejected (400) before touching the database", async () => {
    for (const bad of ["not-a-date", "2026-10-03", "1; drop table messages", "2026-10-03T03:02:37.875185+0000x"]) {
      const res = await call(`?before=${encodeURIComponent(bad)}`);
      expect(res.status, bad).toBe(400);
    }
    expect(calls().filter((c) => c.table === "messages")).toHaveLength(0);
  });

  it("the 'before' cursor is INCLUSIVE (lte), never strict (lt)", async () => {
    await call("?before=2026-10-03T03:02:37.875185%2B00:00&limit=50");
    const methods = calls().map((c) => c.method);
    expect(methods).toContain("lte");
    expect(methods).not.toContain("lt");
  });
});
