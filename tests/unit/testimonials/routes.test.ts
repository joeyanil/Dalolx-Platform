import { beforeEach, describe, expect, it, vi } from "vitest";

const state = {
  user: { id: "u1" } as { id: string } | null,
  founder: true,
  rpcError: null as { message: string } | null,
  rpcData: "t1" as unknown,
};
const adminRpc = vi.fn(async (_n: string, _a?: unknown) => ({ data: state.rpcData, error: state.rpcError }));
const audit = vi.fn(async (..._a: unknown[]) => {});
const securityEvent = vi.fn(async (..._a: unknown[]) => {});
const notifySubmitted = vi.fn(async (..._a: unknown[]) => {});
const notifyEdited = vi.fn(async (..._a: unknown[]) => {});
const revalidate = vi.fn();

vi.mock("@/server/supabase/server-client", () => ({
  createServerSupabaseClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) }, rpc: async () => ({ data: state.founder }) }),
}));
vi.mock("@/server/supabase/admin-client", () => ({ createAdminClient: () => ({ rpc: adminRpc }) }));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: (...a: unknown[]) => audit(...a) }));
vi.mock("@/server/audit/security-event", () => ({ recordSecurityEvent: (...a: unknown[]) => securityEvent(...a) }));
vi.mock("@/server/notifications/domain-events", () => ({
  notifyTestimonialSubmitted: (...a: unknown[]) => notifySubmitted(...a),
  notifyTestimonialEdited: (...a: unknown[]) => notifyEdited(...a),
}));
vi.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => revalidate(...a) }));

import { POST as submit } from "@/app/api/testimonials/route";
import { PATCH as edit } from "@/app/api/testimonials/[id]/route";
import { POST as publish } from "@/app/api/testimonials/[id]/publish/route";
import { POST as unpublish } from "@/app/api/testimonials/[id]/unpublish/route";
import { POST as withdraw } from "@/app/api/testimonials/[id]/withdraw/route";

const ID = "11111111-1111-1111-1111-111111111111";
const PROJECT = "22222222-2222-2222-2222-222222222222";
const req = (body?: unknown) => new Request("http://x/api", { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }) as never;
const ctx = (id = ID) => ({ params: Promise.resolve({ id }) });
const good = { projectId: PROJECT, quote: "They delivered on time and communicated well.", authorName: "Sam Client", consent: true };

beforeEach(() => {
  state.user = { id: "u1" }; state.founder = true; state.rpcError = null; state.rpcData = "t1";
  for (const f of [adminRpc, audit, securityEvent, notifySubmitted, notifyEdited, revalidate]) f.mockClear();
});

describe("POST /api/testimonials (client submits)", () => {
  it("401 without a session, and the database is never called", async () => {
    state.user = null;
    expect((await submit(req(good))).status).toBe(401);
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("400 for bad input — short, oversized, no consent flag, bad project, no body — without touching the database", async () => {
    for (const body of [{ ...good, quote: "short" }, { ...good, quote: "x".repeat(601) }, { ...good, consent: undefined }, { ...good, projectId: "nope" }, {}, undefined]) {
      expect((await submit(req(body))).status).toBe(400);
    }
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("201: calls fn_submit_testimonial as the signed-in user, never sends an organization id, audits and notifies", async () => {
    const res = await submit(req({ ...good, organizationId: "33333333-3333-3333-3333-333333333333", authorTitle: "CTO" }));
    expect(res.status).toBe(201);
    expect(adminRpc).toHaveBeenCalledWith("fn_submit_testimonial", { p_actor: "u1", p_project_id: PROJECT, p_quote: good.quote, p_author_name: "Sam Client", p_author_title: "CTO", p_consent: true });
    expect(JSON.stringify(adminRpc.mock.calls[0])).not.toContain("33333333");
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "TESTIMONIAL_SUBMITTED", entityType: "testimonials", actorId: "u1" });
    expect(notifySubmitted).toHaveBeenCalledTimes(1);
  });
  it("consent unticked is accepted (private feedback)", async () => {
    expect((await submit(req({ ...good, consent: false }))).status).toBe(201);
    expect(adminRpc.mock.calls[0]![1]).toMatchObject({ p_consent: false });
  });
  it("HTML is passed through as text, untouched", async () => {
    await submit(req({ ...good, quote: "<img src=x onerror=alert(1)> lovely work" }));
    expect(adminRpc.mock.calls[0]![1]).toMatchObject({ p_quote: "<img src=x onerror=alert(1)> lovely work" });
  });
  it.each([
    ["only a member of the client organization may share feedback", 403],
    ["project not found", 404],
    ["feedback was already submitted for this project", 409],
    ['duplicate key value violates unique constraint "testimonials_one_per_project"', 409],
    ["feedback can be shared once the project is completed", 422],
    ["quote must be 10-600 characters", 422],
  ])("maps %j to %i, never echoes the database text, and neither audits nor notifies", async (message, status) => {
    state.rpcError = { message };
    const res = await submit(req(good));
    expect(res.status).toBe(status);
    expect(JSON.stringify(await res.json())).not.toContain("constraint");
    expect(audit).not.toHaveBeenCalled();
    expect(notifySubmitted).not.toHaveBeenCalled();
  });
  it("an unknown database failure is a generic 500", async () => {
    state.rpcError = { message: 'relation "secret_table" does not exist' };
    const res = await submit(req(good));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret_table");
  });
});

describe("PATCH /api/testimonials/:id (founder edits the wording)", () => {
  it("401 / 403 / 400 / and the database is untouched for each", async () => {
    state.user = null;
    expect((await edit(req({ quote: "A great team." }), ctx())).status).toBe(401);
    state.user = { id: "u1" }; state.founder = false;
    expect((await edit(req({ quote: "A great team." }), ctx())).status).toBe(403);
    state.founder = true;
    expect((await edit(req({ quote: "A great team." }), ctx("nope"))).status).toBe(400);
    expect((await edit(req({ quote: "short" }), ctx())).status).toBe(400);
    expect((await edit(req({ quote: "x".repeat(601) }), ctx())).status).toBe(400);
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("a non-founder's attempt is recorded as a security event", async () => {
    state.founder = false;
    await edit(req({ quote: "A great team." }), ctx());
    expect(securityEvent.mock.calls[0]![1]).toMatchObject({ userId: "u1", eventType: "forbidden_testimonial_moderation", metadata: { attempt: "edit" } });
  });
  it("200: audits BEFORE and AFTER, tells the client, refreshes the public page", async () => {
    state.rpcData = "They delivered on time.";
    const res = await edit(req({ quote: "A great team." }), ctx());
    expect(res.status).toBe(200);
    expect(adminRpc).toHaveBeenCalledWith("fn_edit_testimonial", { p_actor: "u1", p_id: ID, p_quote: "A great team." });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "TESTIMONIAL_EDITED", entityId: ID, metadata: { before: "They delivered on time.", after: "A great team." } });
    expect(notifyEdited).toHaveBeenCalledWith(expect.anything(), ID);
    expect(revalidate).toHaveBeenCalledWith("/");
  });
  it("saving identical text changes nothing: no audit, no notification", async () => {
    state.rpcData = null;
    const res = await edit(req({ quote: "A great team." }), ctx());
    expect((await res.json()).status).toBe("unchanged");
    expect(audit).not.toHaveBeenCalled();
    expect(notifyEdited).not.toHaveBeenCalled();
  });
  it("404 for an unknown testimonial", async () => {
    state.rpcError = { message: "testimonial not found" };
    expect((await edit(req({ quote: "A great team." }), ctx())).status).toBe(404);
    expect(audit).not.toHaveBeenCalled();
  });
});

describe.each([
  ["publish", publish, "public", "TESTIMONIAL_PUBLISHED"],
  ["unpublish", unpublish, "private", "TESTIMONIAL_UNPUBLISHED"],
] as const)("POST /api/testimonials/:id/%s", (name, handler, visibility, action) => {
  it("401 without a session; 403 for a non-founder (security event recorded); 400 for a bad id — database untouched", async () => {
    state.user = null;
    expect((await handler(req(), ctx())).status).toBe(401);
    state.user = { id: "u1" }; state.founder = false;
    expect((await handler(req(), ctx())).status).toBe(403);
    expect(securityEvent.mock.calls[0]![1]).toMatchObject({ metadata: { attempt: name } });
    state.founder = true;
    expect((await handler(req(), ctx("nope"))).status).toBe(400);
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it(`200: sets visibility ${visibility}, audits ${action}, refreshes the public page`, async () => {
    const res = await handler(req(), ctx());
    expect(res.status).toBe(200);
    expect(adminRpc).toHaveBeenCalledWith("fn_set_testimonial_visibility", { p_actor: "u1", p_id: ID, p_visibility: visibility });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action, entityId: ID });
    expect(revalidate).toHaveBeenCalledWith("/");
  });
  it("422 when the client has not given consent, 404 when unknown — no audit, no refresh", async () => {
    state.rpcError = { message: "the client has not given consent to publish" };
    const res = await handler(req(), ctx());
    expect(res.status).toBe(422);
    state.rpcError = { message: "testimonial not found" };
    expect((await handler(req(), ctx())).status).toBe(404);
    expect(audit).not.toHaveBeenCalled();
    expect(revalidate).not.toHaveBeenCalled();
  });
});

describe("POST /api/testimonials/:id/withdraw (client)", () => {
  it("401, 400 — database untouched", async () => {
    state.user = null;
    expect((await withdraw(req(), ctx())).status).toBe(401);
    state.user = { id: "u1" };
    expect((await withdraw(req(), ctx("nope"))).status).toBe(400);
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("200: withdraws as the signed-in user, audits, and the public page is refreshed at once", async () => {
    state.rpcData = true;
    const res = await withdraw(req(), ctx());
    expect(res.status).toBe(200);
    expect(adminRpc).toHaveBeenCalledWith("fn_withdraw_testimonial", { p_actor: "u1", p_id: ID });
    expect(audit.mock.calls[0]![0]).toMatchObject({ action: "TESTIMONIAL_CONSENT_WITHDRAWN", entityId: ID });
    expect(revalidate).toHaveBeenCalledWith("/");
  });
  it("withdrawing twice is harmless: 200, no second audit entry", async () => {
    state.rpcData = false;
    const res = await withdraw(req(), ctx());
    expect(res.status).toBe(200);
    expect(audit).not.toHaveBeenCalled();
  });
  it("403 for a member of another organization, 404 for an unknown id", async () => {
    state.rpcError = { message: "only a member of the submitting organization may withdraw consent" };
    expect((await withdraw(req(), ctx())).status).toBe(403);
    state.rpcError = { message: "testimonial not found" };
    expect((await withdraw(req(), ctx())).status).toBe(404);
    expect(audit).not.toHaveBeenCalled();
    expect(revalidate).not.toHaveBeenCalled();
  });
});
