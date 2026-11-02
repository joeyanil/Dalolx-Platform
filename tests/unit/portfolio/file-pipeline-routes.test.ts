import { beforeEach, describe, expect, it, vi } from "vitest";

const state = {
  user: { id: "u1", email_confirmed_at: "2026-01-01T00:00:00Z" } as Record<string, unknown> | null,
  rpc: { fn_is_team: true, fn_is_founder_or_owner: true, fn_has_permission: true } as Record<string, boolean>,
  file: { storage_key: "portfolio_public/k", lifecycle_state: "pending", uploaded_by: "u1", category: "portfolio_public", mime_type: "image/png" } as Record<string, unknown> | null,
  head: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]) as Uint8Array | null,
};
const fileUpdate = vi.fn();
const fileInsert = vi.fn();

vi.mock("@/server/supabase/server-client", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    rpc: async (fn: string) => ({ data: state.rpc[fn] ?? false }),
  }),
}));
vi.mock("@/server/supabase/admin-client", () => ({
  createAdminClient: () => ({
    from: () => {
      const c: Record<string, unknown> = {};
      c.select = () => c; c.eq = () => c;
      c.insert = (...a: unknown[]) => { fileInsert(...a); return c; };
      c.update = (...a: unknown[]) => { fileUpdate(...a); return c; };
      c.single = async () => ({ data: { id: "f1" }, error: null });
      c.maybeSingle = async () => ({ data: state.file, error: null });
      (c as { then?: unknown }).then = (res: (v: unknown) => unknown) => res({ error: null });
      return c;
    },
  }),
}));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: async () => {} }));
vi.mock("@/server/rate-limit/limiter", () => ({ checkRateLimit: async () => ({ allowed: true }) }));
vi.mock("@/server/auth/require-verified", () => ({ isEmailVerified: () => true }));
vi.mock("@/server/files/presign", () => ({
  generateStorageKey: () => "portfolio_public/newkey",
  createUploadUrl: async () => "https://r2.example/put",
  verifyObjectExists: async () => ({ exists: true, sizeBytes: 1000, contentType: "image/png", checksum: "abc" }),
  readObjectHead: async () => state.head,
}));

import { POST as uploadUrl } from "@/app/api/files/upload-url/route";
import { POST as complete } from "@/app/api/files/[id]/complete/route";

const ID = "11111111-1111-1111-1111-111111111111";
const upReq = (body: unknown) => new Request("http://x/api", { method: "POST", body: JSON.stringify(body) }) as never;
const png = { category: "portfolio_public", mimeType: "image/png", sizeBytes: 1000 };
const cctx = { params: Promise.resolve({ id: ID }) };
const doComplete = () => complete(new Request("http://x/api", { method: "POST" }) as never, cctx);

beforeEach(() => {
  state.user = { id: "u1", email_confirmed_at: "2026-01-01T00:00:00Z" };
  state.rpc = { fn_is_team: true, fn_is_founder_or_owner: true, fn_has_permission: true };
  state.file = { storage_key: "portfolio_public/k", lifecycle_state: "pending", uploaded_by: "u1", category: "portfolio_public", mime_type: "image/png" };
  state.head = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  fileUpdate.mockClear(); fileInsert.mockClear();
});

describe("POST /api/files/upload-url — portfolio_public is founder/owner only", () => {
  it("201 for a founder/owner", async () => {
    expect((await uploadUrl(upReq(png))).status).toBe(201);
  });
  it("403 for a team member who holds manage_content (the admin role) but is not a founder/owner — no file row is created", async () => {
    state.rpc = { fn_is_team: true, fn_is_founder_or_owner: false, fn_has_permission: true };
    expect((await uploadUrl(upReq(png))).status).toBe(403);
    expect(fileInsert).not.toHaveBeenCalled();
  });
  it("403 for a client, 413 above 5 MB, 422 for a non-image type — all before any file row exists", async () => {
    state.rpc = { fn_is_team: false, fn_is_founder_or_owner: false, fn_has_permission: false };
    expect((await uploadUrl(upReq(png))).status).toBe(403);
    expect((await uploadUrl(upReq({ ...png, sizeBytes: 5 * 1024 * 1024 + 1 }))).status).toBe(413);
    expect((await uploadUrl(upReq({ ...png, mimeType: "application/pdf" }))).status).toBe(422);
    expect(fileInsert).not.toHaveBeenCalled();
  });
});

describe("POST /api/files/[id]/complete — magic bytes for portfolio_public", () => {
  it("200 and the file turns active when the bytes really are a PNG", async () => {
    const res = await doComplete();
    expect(res.status).toBe(200);
    expect(fileUpdate).toHaveBeenCalledWith(expect.objectContaining({ lifecycle_state: "active" }));
  });
  it("422 and the file STAYS pending when a PDF (or anything else) was uploaded under an image content-type", async () => {
    state.head = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0, 0, 0, 0]);
    expect((await doComplete()).status).toBe(422);
    expect(fileUpdate).not.toHaveBeenCalled();
  });
  it("422 when the object's first bytes cannot be read, and for a JPEG signature declared as PNG", async () => {
    state.head = null;
    expect((await doComplete()).status).toBe(422);
    state.head = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
    expect((await doComplete()).status).toBe(422);
    expect(fileUpdate).not.toHaveBeenCalled();
  });
  it("other categories are unaffected (no signature check)", async () => {
    state.file = { ...state.file!, category: "payment_evidence", mime_type: "image/png" };
    state.head = null;
    expect((await doComplete()).status).toBe(200);
  });
});
