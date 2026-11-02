import { beforeEach, describe, expect, it, vi } from "vitest";

const s = { user: { id: "u1" } as { id: string } | null, rpcError: null as string | null, rpcData: true as unknown };
const rpc = vi.fn(async (_fn: string, _a: Record<string, unknown>) => ({ data: s.rpcError ? null : s.rpcData, error: s.rpcError ? { message: s.rpcError } : null }));
const audit = vi.fn(async (..._a: unknown[]) => {});
const notify = vi.fn(async (..._a: unknown[]) => {});
const revalidate = vi.fn();
vi.mock("@/server/supabase/server-client", () => ({ createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user: s.user } }) } }) }));
vi.mock("@/server/supabase/admin-client", () => ({ createAdminClient: () => ({ rpc: (fn: string, a: Record<string, unknown>) => rpc(fn, a) }) }));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: (...a: unknown[]) => audit(...a) }));
vi.mock("@/server/notifications/domain-events", () => ({ notifyTestimonialReconsented: (...a: unknown[]) => notify(...a) }));
vi.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => revalidate(...a) }));

import { POST } from "@/app/api/testimonials/[id]/consent/route";

const ID = "11111111-1111-1111-1111-111111111111";
const call = (id = ID) => POST(new Request("http://x", { method: "POST" }) as never, { params: Promise.resolve({ id }) });
beforeEach(() => { s.user = { id: "u1" }; s.rpcError = null; s.rpcData = true; for (const f of [rpc, audit, notify, revalidate]) f.mockClear(); });

describe("POST /api/testimonials/:id/consent (client gives consent again)", () => {
  it("401 / 400 — the database is untouched", async () => {
    s.user = null;
    expect((await call()).status).toBe(401);
    s.user = { id: "u1" };
    expect((await call("nope")).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("200: acts as the session user, audits, tells the founders — and does NOT publish or refresh the public site", async () => {
    const res = await call();
    expect(await res.json()).toEqual({ status: "consent_given", changed: true });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("fn_regrant_testimonial_consent", { p_actor: "u1", p_id: ID });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "TESTIMONIAL_CONSENT_GIVEN", entityId: ID, actorId: "u1" });
    expect(notify).toHaveBeenCalledWith(expect.anything(), ID);
    expect(revalidate).not.toHaveBeenCalled();
    expect(rpc.mock.calls.some(([fn]) => fn === "fn_set_testimonial_visibility")).toBe(false);
  });
  it("giving consent twice is harmless: 200, no second audit entry, no second notification", async () => {
    s.rpcData = false;
    const res = await call();
    expect(res.status).toBe(200);
    expect((await res.json()).changed).toBe(false);
    expect(audit).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });
  it.each([["only a member of the submitting organization may give consent", 403], ["testimonial not found", 404]])("database refusal %j → %i; nothing audited or notified", async (message, status) => {
    s.rpcError = message;
    expect((await call()).status).toBe(status);
    expect(audit).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });
});
