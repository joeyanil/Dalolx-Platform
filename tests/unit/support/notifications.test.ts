import { beforeEach, describe, expect, it, vi } from "vitest";

const emit = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/server/notifications/events", () => ({ emitNotificationEvent: (...a: unknown[]) => emit(...a) }));

import { notifySupportRequestSubmitted, notifySupportRequestUpdated } from "@/server/notifications/domain-events";

type Data = Record<string, unknown>;
// A tiny table-driven fake of the query builder: every filter returns the builder, awaiting or maybeSingle() resolves the table's data.
const fakeAdmin = (tables: Record<string, unknown>) => ({
  from: (name: string) => {
    const b: Record<string, unknown> = {};
    // A table may be a plain value, or a function of the filters applied (so the same table can answer two different queries).
    const eqs: Array<[string, unknown]> = [];
    const resolve = () => { const t = tables[name]; return typeof t === "function" ? (t as (e: Array<[string, unknown]>) => unknown)(eqs) : t; };
    b.select = () => b;
    b.in = () => b;
    b.eq = (c: string, v: unknown) => { eqs.push([c, v]); return b; };
    b.maybeSingle = async () => ({ data: (resolve() as Data | null) ?? null });
    b.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: resolve() ?? [] }).then(res);
    return b;
  },
}) as never;

beforeEach(() => emit.mockClear());

describe("notifySupportRequestSubmitted", () => {
  const tables = {
    support_requests: { subject: "Cannot see my invoice", category: "payment", organizations: { name: "Acme" } },
    permissions: { id: "perm-1" }, system_owners: [{ user_id: "owner" }], role_permissions: [{ role_id: "r1" }],
    // the founders query filters on roles.key = founder; the permission query does not
    user_roles: (eqs: Array<[string, unknown]>) => (eqs.some(([c]) => c === "roles.key") ? [{ user_id: "founder" }] : [{ user_id: "pm" }]),
  };
  it("tells everyone who handles requests (permission holders, founders, owner) once each, at Standard priority, linking to the queue", async () => {
    await notifySupportRequestSubmitted(fakeAdmin(tables), "req-1");
    const e = emit.mock.calls[0]![1] as { recipientUserIds: string[]; priority: string; link: string; title: string; body: string; eventType: string; entityId: string };
    expect(new Set(e.recipientUserIds)).toEqual(new Set(["pm", "founder", "owner"]));
    expect(e.recipientUserIds).toHaveLength(3);
    expect(e).toMatchObject({ eventType: "support.submitted", priority: "normal", link: "/team/support", entityId: "req-1", title: "New support request from Acme", body: "Cannot see my invoice" });
  });
  it("does nothing for a request that does not exist", async () => {
    await notifySupportRequestSubmitted(fakeAdmin({}), "missing");
    expect(emit).not.toHaveBeenCalled();
  });
});

describe("notifySupportRequestUpdated", () => {
  const tables = { support_requests: { organization_id: "org-1", subject: "Cannot see my invoice", status: "in_progress" }, organization_members: [{ user_id: "c1" }, { user_id: "c2" }] };
  it("a reply goes to every member of the CLIENT organization, linking to their support page", async () => {
    await notifySupportRequestUpdated(fakeAdmin(tables), "req-1", { responseChanged: true });
    expect(emit.mock.calls[0]![1]).toMatchObject({ eventType: "support.updated", priority: "normal", title: "Dalolx replied to your support request", link: "/dashboard/support", recipientUserIds: ["c1", "c2"] });
  });
  it("a status-only change says what the status is now", async () => {
    await notifySupportRequestUpdated(fakeAdmin(tables), "req-1", { responseChanged: false });
    expect(emit.mock.calls[0]![1]).toMatchObject({ title: "Your support request is now in progress" });
  });
  it("does nothing for a request that does not exist", async () => {
    await notifySupportRequestUpdated(fakeAdmin({}), "missing", { responseChanged: true });
    expect(emit).not.toHaveBeenCalled();
  });
});
