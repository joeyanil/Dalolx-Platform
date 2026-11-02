import { beforeEach, describe, expect, it, vi } from "vitest";

const bytesStream = () => new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array([1, 2, 3])); c.close(); } });
type Row = { id: string; project: unknown; file: unknown } | null;
const state = {
  row: null as Row,
  dbError: null as { message: string } | null,
  object: { body: bytesStream(), contentLength: 3 } as { body: ReadableStream<Uint8Array>; contentLength?: number } | null,
};
const getObjectStream = vi.fn(async (_key: string) => state.object);

vi.mock("@/server/supabase/admin-client", () => ({
  createAdminClient: () => ({
    from: () => {
      const c: Record<string, unknown> = {};
      c.select = () => c; c.eq = () => c;
      c.maybeSingle = async () => ({ data: state.row, error: state.dbError });
      return c;
    },
  }),
}));
vi.mock("@/server/files/presign", () => ({ getObjectStream: (k: string) => getObjectStream(k) }));

import { GET } from "@/app/api/public-media/[id]/route";

const ID = "11111111-1111-1111-1111-111111111111";
const KEY = "portfolio_public/abcdef0123456789secret";
const get = (id = ID, headers: Record<string, string> = {}) => GET(new Request("http://x/api/public-media/" + id, { headers }) as never, { params: Promise.resolve({ id }) });
const publicRow = (over: Partial<{ visibility: string; mime: string | null; state: string; category: string }> = {}): Row => ({
  id: ID,
  project: { visibility: over.visibility ?? "public" },
  file: { storage_key: KEY, mime_type: over.mime === undefined ? "image/webp" : over.mime, lifecycle_state: over.state ?? "active", category: over.category ?? "portfolio_public" },
});

beforeEach(() => {
  state.row = publicRow(); state.dbError = null;
  state.object = { body: bytesStream(), contentLength: 3 };
  getObjectStream.mockClear();
});

async function notFoundBody(res: Response) { expect(res.status).toBe(404); return JSON.stringify(await res.json()); }

describe("GET /api/public-media/[id]", () => {
  it("200 for an image of a PUBLIC case study: stored content-type, nosniff, public cache header, no R2 key anywhere", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600, stale-while-revalidate=86400");
    expect([...res.headers.values()].join("|")).not.toContain("abcdef0123456789secret");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
    expect(getObjectStream).toHaveBeenCalledWith(KEY);
  });
  it("the content-type comes from the stored file row, never from the request", async () => {
    state.row = publicRow({ mime: "image/png" });
    const res = await get(ID, { accept: "text/html", "content-type": "text/html", "x-content-type": "text/html" });
    expect(res.headers.get("content-type")).toBe("image/png");
  });
  it("a private case study, an unknown id, a malformed id and a DB error all return the IDENTICAL 404 — and R2 is never read", async () => {
    const bodies: string[] = [];
    state.row = publicRow({ visibility: "private" });
    bodies.push(await notFoundBody(await get()));
    state.row = null;
    bodies.push(await notFoundBody(await get()));
    bodies.push(await notFoundBody(await get("not-a-uuid")));
    state.row = publicRow(); state.dbError = { message: "boom" };
    bodies.push(await notFoundBody(await get()));
    expect(new Set(bodies).size).toBe(1);
    expect(getObjectStream).not.toHaveBeenCalled();
  });
  it("404 (same shape) when the file is not active, in another category, has a non-image/missing type, or R2 cannot be read", async () => {
    for (const row of [publicRow({ state: "pending" }), publicRow({ state: "scheduled_for_deletion" }), publicRow({ category: "payment_evidence" }), publicRow({ mime: "text/html" }), publicRow({ mime: "image/svg+xml" }), publicRow({ mime: null })]) {
      state.row = row;
      expect((await get()).status).toBe(404);
    }
    state.row = publicRow(); state.object = null;
    expect((await get()).status).toBe(404);
  });
  it("accepts a project/file embedded as a one-element array as well as an object (PostgREST shapes)", async () => {
    state.row = { id: ID, project: [{ visibility: "public" }], file: [{ storage_key: KEY, mime_type: "image/jpeg", lifecycle_state: "active", category: "portfolio_public" }] };
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
  });
});
