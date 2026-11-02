/**
 * Phase 10 (F-11): when the database refuses a decision because the actor is not a member of the
 * project's CLIENT organization (e.g. a team member who can SEE the row via RLS), the five
 * client-decision routes must answer 403 "forbidden" — not 500, not the raw database message —
 * and must NOT write an audit event or fire a notification for an action that did not happen.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { rpc, audit, notify } = vi.hoisted(() => ({
  rpc: vi.fn(),
  audit: vi.fn(async (..._a: unknown[]) => {}),
  notify: vi.fn(async (..._a: unknown[]) => {}),
}));

vi.mock("@/server/supabase/admin-client", () => ({ createAdminClient: () => ({ rpc }) }));
vi.mock("@/server/supabase/server-client", () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "engineer-1" } } }) },
    // RLS lets a TEAM member read every row — this is the lookup that used to be the only gate.
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "row" } }) }) }) }),
  }),
}));
vi.mock("@/server/audit/log", () => ({ writeAuditEvent: audit }));
vi.mock("@/server/notifications/domain-events", () => ({
  notifyQuoteResponded: notify, notifyMilestoneApproved: notify, notifyDisputeOpened: notify,
  notifyMilestoneRevisionRequested: notify, notifyContractAccepted: notify,
}));

import { POST as quoteRespond } from "@/app/api/quotes/[id]/respond/route";
import { POST as msApprove } from "@/app/api/milestones/[id]/approve/route";
import { POST as msDispute } from "@/app/api/milestones/[id]/dispute/route";
import { POST as msRevision } from "@/app/api/milestones/[id]/request-revision/route";
import { POST as contractAccept } from "@/app/api/contracts/[id]/accept/route";

const ID = "11111111-1111-4111-8111-111111111111";
const DB_REFUSAL = "actor is not a member of the project's client organization";

const cases: [string, (b: unknown) => Promise<Response>, unknown][] = [
  ["quotes/:id/respond", (b) => quoteRespond(call(b), { params: Promise.resolve({ id: ID }) }), { decision: "accept" }],
  ["milestones/:id/approve", (b) => msApprove(call(b), { params: Promise.resolve({ id: ID }) }), {}],
  ["milestones/:id/dispute", (b) => msDispute(call(b), { params: Promise.resolve({ id: ID }) }), { comment: "x" }],
  ["milestones/:id/request-revision", (b) => msRevision(call(b), { params: Promise.resolve({ id: ID }) }), { comment: "x" }],
  ["contracts/:id/accept", (b) => contractAccept(call(b), { params: Promise.resolve({ id: ID }) }), { versionNumber: 1, documentHash: "h" }],
];
const call = (b: unknown) =>
  new NextRequest("http://localhost/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });

beforeEach(() => { rpc.mockReset(); audit.mockClear(); notify.mockClear(); });

describe.each(cases)("%s", (_name, run, body) => {
  it("DB refusal (actor not in the client org) → 403 'forbidden', raw message not leaked, no audit, no notification", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: DB_REFUSAL } });
    const res = await run(body);
    expect(res.status).toBe(403);
    const text = JSON.stringify(await res.json());
    expect(text).toContain("forbidden");
    expect(text).not.toContain("organization");
    expect(audit).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it("the acting user id is the SESSION user, never taken from the request body", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: DB_REFUSAL } });
    await run({ ...(body as object), actorId: "someone-else", p_actor_id: "someone-else" });
    expect(rpc).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ p_actor_id: "engineer-1" }));
  });
});
