import { beforeEach, describe, expect, it, vi } from "vitest";

const state = {
  user: { id: "u1" } as { id: string } | null,
  founder: true,
  insert: { data: { id: "cs1", slug: "acme-portal" } as unknown, error: null as { message: string } | null },
  current: { data: { id: "cs1", slug: "acme-portal", visibility: "private" } as unknown },
  updated: { data: { id: "cs1", slug: "acme-portal", visibility: "private" } as unknown, error: null as { message: string } | null },
  sourceStatus: "completed" as string | null,
  mediaOwner: "cs1" as string | null,
  rpcError: null as { message: string } | null,
  rpcData: "m1" as unknown,
};
const adminRpc = vi.fn(async (_n: string, _a?: unknown) => ({ data: state.rpcData, error: state.rpcError }));
const insertSpy = vi.fn();
const updateSpy = vi.fn();
const audit = vi.fn(async (..._a: unknown[]) => {});
const securityEvent = vi.fn(async (..._a: unknown[]) => {});
const revalidate = vi.fn();

// A tiny chainable query-builder stand-in: every method returns the chain, terminal calls resolve a canned result.
function chain(result: () => unknown) {
  const c: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "insert", "update"]) c[m] = (...a: unknown[]) => { if (m === "insert") insertSpy(...a); if (m === "update") updateSpy(...a); return c; };
  c.single = async () => result();
  c.maybeSingle = async () => result();
  return c;
}

vi.mock("@/server/supabase/server-client", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    rpc: async () => ({ data: state.founder }),
    from: () => {
      // insert → state.insert; update → state.updated; plain select → state.current. Decide lazily on the terminal call.
      const c: Record<string, unknown> = {};
      let mode: "select" | "insert" | "update" = "select";
      for (const m of ["select", "eq", "order"]) c[m] = () => c;
      c.insert = (...a: unknown[]) => { mode = "insert"; insertSpy(...a); return c; };
      c.update = (...a: unknown[]) => { mode = "update"; updateSpy(...a); return c; };
      const resolve = async () => (mode === "insert" ? state.insert : mode === "update" ? state.updated : { data: state.current.data, error: null });
      c.single = resolve; c.maybeSingle = resolve;
      return c;
    },
  }),
}));
vi.mock("@/server/supabase/admin-client", () => ({
  createAdminClient: () => ({
    rpc: adminRpc,
    from: (table: string) => chain(() => table === "projects"
      ? { data: state.sourceStatus ? { status: state.sourceStatus } : null }
      : { data: state.mediaOwner ? { portfolio_project_id: state.mediaOwner } : null }),
  }),
}));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: (...a: unknown[]) => audit(...a) }));
vi.mock("@/server/audit/security-event", () => ({ recordSecurityEvent: (...a: unknown[]) => securityEvent(...a) }));
vi.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => revalidate(...a) }));

import { POST as create } from "@/app/api/portfolio-projects/route";
import { PATCH as update } from "@/app/api/portfolio-projects/[id]/route";
import { POST as addMedia } from "@/app/api/portfolio-projects/[id]/media/route";
import { PATCH as patchMedia, DELETE as removeMedia } from "@/app/api/portfolio-projects/[id]/media/[mediaId]/route";

const ID = "11111111-1111-1111-1111-111111111111";
const MEDIA = "22222222-2222-2222-2222-222222222222";
const FILE = "33333333-3333-3333-3333-333333333333";
const SOURCE = "44444444-4444-4444-4444-444444444444";
const req = (body?: unknown, method = "POST") => new Request("http://x/api", { method, body: body === undefined ? undefined : JSON.stringify(body) }) as never;
const ctx = (id = ID) => ({ params: Promise.resolve({ id }) });
const mctx = (id = ID, mediaId = MEDIA) => ({ params: Promise.resolve({ id, mediaId }) });
const good = { title: "Acme customer portal", slug: "acme-portal" };

beforeEach(() => {
  state.user = { id: "u1" }; state.founder = true; state.rpcError = null; state.rpcData = "m1"; state.sourceStatus = "completed"; state.mediaOwner = ID;
  state.insert = { data: { id: "cs1", slug: "acme-portal" }, error: null };
  state.current = { data: { id: "cs1", slug: "acme-portal", visibility: "private" } };
  state.updated = { data: { id: "cs1", slug: "acme-portal", visibility: "private" }, error: null };
  for (const f of [adminRpc, insertSpy, updateSpy, audit, securityEvent, revalidate]) f.mockClear();
});

describe("POST /api/portfolio-projects", () => {
  it("401 without a session; nothing is written", async () => {
    state.user = null;
    expect((await create(req(good))).status).toBe(401);
    expect(insertSpy).not.toHaveBeenCalled();
  });
  it("403 for a non-founder, records a security event, writes nothing", async () => {
    state.founder = false;
    expect((await create(req(good))).status).toBe(403);
    expect(securityEvent).toHaveBeenCalledTimes(1);
    expect(insertSpy).not.toHaveBeenCalled();
  });
  it("400 for bad input (short title, bad slug, oversized summary, no body)", async () => {
    for (const b of [{ ...good, title: "ab" }, { ...good, slug: "Bad Slug" }, { ...good, summary: "x".repeat(301) }, undefined]) {
      expect((await create(req(b))).status).toBe(400);
    }
    expect(insertSpy).not.toHaveBeenCalled();
  });
  it("422 when publishing without confirmedReal (absent or false); nothing is written", async () => {
    expect((await create(req({ ...good, visibility: "public" }))).status).toBe(422);
    expect((await create(req({ ...good, visibility: "public", confirmedReal: false }))).status).toBe(422);
    expect(insertSpy).not.toHaveBeenCalled();
  });
  it("422 for a source project that is not completed, 404 when it does not exist", async () => {
    state.sourceStatus = "in_progress";
    expect((await create(req({ ...good, sourceProjectId: SOURCE }))).status).toBe(422);
    state.sourceStatus = null;
    expect((await create(req({ ...good, sourceProjectId: SOURCE }))).status).toBe(404);
    expect(insertSpy).not.toHaveBeenCalled();
  });
  it("409 when the slug is already used (the database unique error is mapped, not leaked)", async () => {
    state.insert = { data: null, error: { message: 'duplicate key value violates unique constraint "portfolio_projects_slug_key"' } };
    const res = await create(req(good));
    expect(res.status).toBe(409);
    expect(JSON.stringify(await res.json())).not.toMatch(/constraint|portfolio_projects_slug_key/);
  });
  it("201 private: inserts through the caller's own client, audits, no revalidation needed", async () => {
    const res = await create(req({ ...good, summary: "Short", sourceProjectId: SOURCE }));
    expect(res.status).toBe(201);
    expect(insertSpy).toHaveBeenCalledWith(expect.objectContaining({ slug: "acme-portal", visibility: "private", source_project_id: SOURCE }));
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "PORTFOLIO_CREATED" }));
    expect(revalidate).not.toHaveBeenCalled();
  });
  it("201 public with confirmedReal: revalidates /, /portfolio and the case-study pages", async () => {
    const res = await create(req({ ...good, visibility: "public", confirmedReal: true }));
    expect(res.status).toBe(201);
    const paths = revalidate.mock.calls.map((c) => c[0]);
    expect(paths).toEqual(expect.arrayContaining(["/", "/portfolio", "/portfolio/[slug]"]));
  });
});

describe("PATCH /api/portfolio-projects/[id]", () => {
  it("401 / 403 / 400 (bad id, empty update) / 404 (unknown case study)", async () => {
    state.user = null;
    expect((await update(req({ title: "New title" }, "PATCH"), ctx())).status).toBe(401);
    state.user = { id: "u1" }; state.founder = false;
    expect((await update(req({ title: "New title" }, "PATCH"), ctx())).status).toBe(403);
    expect(securityEvent).toHaveBeenCalled();
    state.founder = true;
    expect((await update(req({ title: "New title" }, "PATCH"), ctx("not-a-uuid"))).status).toBe(400);
    expect((await update(req({}, "PATCH"), ctx())).status).toBe(400);
    state.current = { data: null };
    expect((await update(req({ title: "New title" }, "PATCH"), ctx())).status).toBe(404);
    expect(updateSpy).not.toHaveBeenCalled();
  });
  it("422 for visibility public without confirmedReal; nothing is written", async () => {
    expect((await update(req({ visibility: "public" }, "PATCH"), ctx())).status).toBe(422);
    expect(updateSpy).not.toHaveBeenCalled();
  });
  it("422 for a non-completed source project", async () => {
    state.sourceStatus = "in_progress";
    expect((await update(req({ sourceProjectId: SOURCE }, "PATCH"), ctx())).status).toBe(422);
  });
  it("409 on a duplicate slug", async () => {
    state.updated = { data: null, error: { message: "duplicate key value violates unique constraint" } };
    expect((await update(req({ slug: "taken-slug" }, "PATCH"), ctx())).status).toBe(409);
  });
  it("200: text edit audits and revalidates; a visibility change adds its own audit event", async () => {
    expect((await update(req({ title: "A better title" }, "PATCH"), ctx())).status).toBe(200);
    expect(audit).toHaveBeenCalledTimes(1);
    expect(revalidate).toHaveBeenCalled();
    audit.mockClear();
    state.updated = { data: { id: "cs1", slug: "acme-portal", visibility: "public" }, error: null };
    expect((await update(req({ visibility: "public", confirmedReal: true }, "PATCH"), ctx())).status).toBe(200);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "PORTFOLIO_VISIBILITY_CHANGED", metadata: { from: "private", to: "public" } }));
  });
  it("unpublishing (private) needs no confirmation and revalidates at once", async () => {
    state.current = { data: { id: "cs1", slug: "acme-portal", visibility: "public" } };
    expect((await update(req({ visibility: "private" }, "PATCH"), ctx())).status).toBe(200);
    expect(revalidate).toHaveBeenCalled();
  });
});

describe("POST /api/portfolio-projects/[id]/media", () => {
  const ok = { fileId: FILE, altText: "A dashboard" };
  it("401 / 403 (non-founder, security event, DB function never called) / 400 (no alt text, bad ids)", async () => {
    state.user = null;
    expect((await addMedia(req(ok), ctx())).status).toBe(401);
    state.user = { id: "u1" }; state.founder = false;
    expect((await addMedia(req(ok), ctx())).status).toBe(403);
    expect(securityEvent).toHaveBeenCalled();
    state.founder = true;
    for (const b of [{ fileId: FILE }, { fileId: FILE, altText: "" }, { fileId: "x", altText: "ok" }, undefined]) expect((await addMedia(req(b), ctx())).status).toBe(400);
    expect((await addMedia(req(ok), ctx("nope"))).status).toBe(400);
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("201: calls fn_add_portfolio_media as the signed-in user, audits and revalidates", async () => {
    const res = await addMedia(req(ok), ctx());
    expect(res.status).toBe(201);
    expect(adminRpc).toHaveBeenCalledWith("fn_add_portfolio_media", { p_actor: "u1", p_portfolio_id: ID, p_file_id: FILE, p_alt: "A dashboard" });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "PORTFOLIO_MEDIA_ADDED" }));
    expect(revalidate).toHaveBeenCalled();
  });
  it("maps database refusals without leaking their text: 9th image 409, wrong category 422, unfinished 409, reused 409, unknown 404", async () => {
    const cases: [string, number][] = [
      ["a case study can have at most 8 images", 409], ["file is not a portfolio image", 422], ["file upload is not finished", 409],
      ["file is already used by a case study", 409], ["case study not found", 404], ["file not found", 404],
      ["file was not uploaded by a founder or the owner", 403], ["something internal exploded", 500],
    ];
    for (const [message, status] of cases) {
      state.rpcError = { message };
      const res = await addMedia(req(ok), ctx());
      expect(res.status, message).toBe(status);
      if (status === 500) expect(JSON.stringify(await res.json())).not.toContain("exploded");
    }
    expect(revalidate).not.toHaveBeenCalled();
  });
});

describe("PATCH/DELETE /api/portfolio-projects/[id]/media/[mediaId]", () => {
  it("401 / 403 / 400 for every verb, and the DB function is never called", async () => {
    state.user = null;
    expect((await patchMedia(req({ direction: "up" }, "PATCH"), mctx())).status).toBe(401);
    expect((await removeMedia(req(undefined, "DELETE"), mctx())).status).toBe(401);
    state.user = { id: "u1" }; state.founder = false;
    expect((await patchMedia(req({ direction: "up" }, "PATCH"), mctx())).status).toBe(403);
    expect((await removeMedia(req(undefined, "DELETE"), mctx())).status).toBe(403);
    state.founder = true;
    expect((await patchMedia(req({ direction: "sideways" }, "PATCH"), mctx())).status).toBe(400);
    expect((await patchMedia(req({ altText: "" }, "PATCH"), mctx())).status).toBe(400);
    expect((await patchMedia(req({ direction: "up" }, "PATCH"), mctx("bad", MEDIA))).status).toBe(400);
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("404 when the image belongs to a DIFFERENT case study than the one in the URL (or does not exist)", async () => {
    state.mediaOwner = "99999999-9999-9999-9999-999999999999";
    expect((await patchMedia(req({ direction: "up" }, "PATCH"), mctx())).status).toBe(404);
    expect((await removeMedia(req(undefined, "DELETE"), mctx())).status).toBe(404);
    state.mediaOwner = null;
    expect((await removeMedia(req(undefined, "DELETE"), mctx())).status).toBe(404);
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("move: calls fn_move_portfolio_media; revalidates only when the order really changed", async () => {
    state.rpcData = true;
    expect((await patchMedia(req({ direction: "down" }, "PATCH"), mctx())).status).toBe(200);
    expect(adminRpc).toHaveBeenCalledWith("fn_move_portfolio_media", { p_actor: "u1", p_media_id: MEDIA, p_direction: "down" });
    expect(revalidate).toHaveBeenCalled();
    revalidate.mockClear();
    state.rpcData = false;
    const res = await patchMedia(req({ direction: "up" }, "PATCH"), mctx());
    expect(await res.json()).toEqual({ moved: false });
    expect(revalidate).not.toHaveBeenCalled();
  });
  it("alt text: calls fn_set_portfolio_media_alt, audits and revalidates", async () => {
    expect((await patchMedia(req({ altText: "Team at work" }, "PATCH"), mctx())).status).toBe(200);
    expect(adminRpc).toHaveBeenCalledWith("fn_set_portfolio_media_alt", { p_actor: "u1", p_media_id: MEDIA, p_alt: "Team at work" });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "PORTFOLIO_MEDIA_ALT_CHANGED" }));
  });
  it("remove: calls fn_remove_portfolio_media (row + file schedule happen inside it), audits and revalidates", async () => {
    expect((await removeMedia(req(undefined, "DELETE"), mctx())).status).toBe(200);
    expect(adminRpc).toHaveBeenCalledWith("fn_remove_portfolio_media", { p_actor: "u1", p_media_id: MEDIA });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "PORTFOLIO_MEDIA_REMOVED" }));
    expect(revalidate).toHaveBeenCalled();
  });
  it("maps a database not-found to 404", async () => {
    state.rpcError = { message: "image not found" };
    expect((await removeMedia(req(undefined, "DELETE"), mctx())).status).toBe(404);
  });
});
