import { describe, it, expect, vi, beforeEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

// The one real I/O boundary this whole file needs to cross without a real
// network call — the email provider requires BREVO_API_KEY, which isn't set in test
// env by design (see brevo-adapter.ts's "fail loudly on missing config").
// Everything else under test (domain-events.ts, events.ts) runs unmocked,
// real production code, against the fake Supabase client below.
vi.mock("@/server/notifications/email/delivery", () => ({
  queueAndSendEmail: vi.fn(async () => {}),
}));

import { queueAndSendEmail as sendNotificationEmail } from "@/server/notifications/email/delivery";
import { emitNotificationEvent } from "@/server/notifications/events";
import {
  notifyPaymentVerified,
  notifyMilestoneDelivered,
  notifyDisputeOpened,
  notifyNewMessage,
  notifyOwnershipTransferred,
} from "@/server/notifications/domain-events";

// ---------------------------------------------------------------------------
// A minimal, honest fake of the supabase-js query builder — no ORM
// semantics beyond what domain-events.ts/events.ts actually call
// (select/eq/in/is/limit/maybeSingle, plus a thenable for the un-.single()
// array queries), backed by plain in-memory fixture tables. This is the
// only reasonable place to draw the mock boundary: real Postgres already
// verifies fn_emit_notification_event itself for real
// (supabase/tests/20_notification_fanout.sql) — what that file *cannot*
// reach from SQL is which recipients each domain event computes and
// whether email dispatch respects preferences, which is exactly what this
// file is for.
// ---------------------------------------------------------------------------
type Row = Record<string, unknown>;

function getPath(row: Row, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => {
    if (acc == null || typeof acc !== "object") return undefined;
    return (acc as Row)[key];
  }, row);
}

function makeFakeAdmin(
  tables: Record<string, Row[]>,
  opts?: { emailByUser?: Record<string, string> },
) {
  // Named only to give the mock its call signature for the assertions
  // below (rpc.mock.calls[0] needs to type as [string, params], not
  // [never]) — the implementation itself doesn't need either argument.
  const rpc = vi.fn(async (_fn: string, _params: Record<string, unknown>) => ({ data: "evt-fake-1", error: null }));
  const getUserById = vi.fn(async (userId: string) => ({
    data: { user: opts?.emailByUser?.[userId] ? { email: opts.emailByUser[userId] } : null },
  }));

  function from(table: string) {
    const rows = tables[table] ?? [];
    const filters: Array<(r: Row) => boolean> = [];
    let limitN: number | null = null;

    const builder = {
      select() {
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push((r) => getPath(r, col) === val);
        return builder;
      },
      in(col: string, vals: unknown[]) {
        filters.push((r) => vals.includes(getPath(r, col)));
        return builder;
      },
      is(col: string, val: null) {
        filters.push((r) => getPath(r, col) === val);
        return builder;
      },
      limit(n: number) {
        limitN = n;
        return builder;
      },
      async maybeSingle() {
        const filtered = rows.filter((r) => filters.every((f) => f(r)));
        return { data: filtered[0] ?? null, error: null };
      },
      then(resolve: (v: { data: Row[]; error: null }) => unknown) {
        let filtered = rows.filter((r) => filters.every((f) => f(r)));
        if (limitN != null) filtered = filtered.slice(0, limitN);
        return Promise.resolve({ data: filtered, error: null }).then(resolve);
      },
    };
    return builder;
  }

  const admin = {
    from,
    rpc,
    auth: { admin: { getUserById } },
  } as unknown as SupabaseClient;

  return { admin, rpc, getUserById };
}

// Shared RBAC fixture used by every test below that goes through
// getUsersWithPermissionIds or getFounderIds — `founder1` and `pm1` both
// hold manage_projects (via role_permissions), `eng1`/`eng2` are plain
// project_members with no such permission, and `owner1` sits outside RBAC
// entirely (Invariant 1), same shape as this app's real seed data
// (00000000000014_seed_data.sql).
const rbacTables = {
  permissions: [{ id: "perm-manage-projects", key: "manage_projects" }],
  role_permissions: [
    { role_id: "role-founder", permission_id: "perm-manage-projects" },
    { role_id: "role-pm", permission_id: "perm-manage-projects" },
  ],
  user_roles: [
    { user_id: "founder1", role_id: "role-founder", roles: { key: "founder" } },
    { user_id: "pm1", role_id: "role-pm", roles: { key: "project_manager" } },
    { user_id: "eng1", role_id: "role-eng", roles: { key: "engineer" } },
  ],
  system_owners: [{ user_id: "owner1" }],
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("notifyPaymentVerified (DoD sample domain: payment)", () => {
  it("notifies every organization member with the right event shape", async () => {
    const { admin, rpc } = makeFakeAdmin({
      payments: [{ id: "pay1", organization_id: "org1", amount: 500, currency: "USD" }],
      organization_members: [
        { organization_id: "org1", user_id: "client1" },
        { organization_id: "org1", user_id: "client2" },
      ],
    });

    await notifyPaymentVerified(admin, "pay1");

    expect(rpc).toHaveBeenCalledTimes(1);
    const [name, params] = rpc.mock.calls[0]!;
    expect(name).toBe("fn_emit_notification_event");
    expect(params.p_event_type).toBe("payment.verified");
    expect(params.p_priority).toBe("important");
    expect(params.p_entity_id).toBe("pay1");
    expect(params.p_recipient_user_ids).toEqual(expect.arrayContaining(["client1", "client2"]));
    expect((params.p_recipient_user_ids as string[]).length).toBe(2);
  });

  it("is a no-op when the payment doesn't exist (no RPC call, doesn't throw)", async () => {
    const { admin, rpc } = makeFakeAdmin({ payments: [], organization_members: [] });
    await expect(notifyPaymentVerified(admin, "missing")).resolves.toBeUndefined();
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("notifyMilestoneDelivered (DoD sample domain: milestone)", () => {
  it("notifies the project's client-org members, not the team", async () => {
    const { admin, rpc } = makeFakeAdmin({
      milestones: [{ id: "ms1", project_id: "proj1", title: "Design phase" }],
      projects: [{ id: "proj1", organization_id: "org1" }],
      organization_members: [{ organization_id: "org1", user_id: "client1" }],
      project_members: [{ project_id: "proj1", user_id: "eng1" }],
    });

    await notifyMilestoneDelivered(admin, "ms1");

    const [, params] = rpc.mock.calls[0]!;
    expect(params.p_event_type).toBe("milestone.delivered");
    expect(params.p_priority).toBe("important");
    expect(params.p_recipient_user_ids).toEqual(["client1"]);
    expect(params.p_link).toBe("/dashboard/projects/proj1/milestones");
  });
});

describe("notifyDisputeOpened (DoD sample domain: dispute — regression coverage for the recipient fix)", () => {
  it("notifies manage_projects holders (founder + PM), and critically NOT plain project engineers", async () => {
    const { admin, rpc } = makeFakeAdmin({
      milestones: [{ id: "ms1", project_id: "proj1", title: "Design phase" }],
      project_members: [
        { project_id: "proj1", user_id: "eng1" },
        { project_id: "proj1", user_id: "eng2" },
      ],
      ...rbacTables,
    });

    await notifyDisputeOpened(admin, "ms1", "not what we agreed on");

    const [, params] = rpc.mock.calls[0]!;
    const recipients = params.p_recipient_user_ids as string[];
    expect(params.p_event_type).toBe("dispute.opened");
    expect(params.p_priority).toBe("critical");
    // The fix: founders/PMs/owner (who can act via manage_projects) are in.
    expect(recipients).toEqual(expect.arrayContaining(["founder1", "pm1", "owner1"]));
    // The bug being fixed: an engineer on the project team with no
    // manage_projects permission must NOT be a recipient just because they
    // were assigned to the project — this is the exact regression this test
    // exists to catch if getProjectTeamMemberIds ever creeps back in here.
    expect(recipients).not.toContain("eng1");
    expect(recipients).not.toContain("eng2");
    expect(recipients.length).toBe(3);
  });
});

describe("notifyNewMessage (DoD sample domain: message)", () => {
  it("splits recipients into team and client links and excludes the sender", async () => {
    const { admin, rpc } = makeFakeAdmin({
      conversations: [{ id: "conv1", type: "project", project_id: "proj1" }],
      project_members: [
        { project_id: "proj1", user_id: "eng1" },
        { project_id: "proj1", user_id: "eng2" },
      ],
      projects: [{ id: "proj1", organization_id: "org1" }],
      organization_members: [{ organization_id: "org1", user_id: "client1" }],
    });

    await notifyNewMessage(admin, "conv1", "eng1", "Here's the update you asked for");

    expect(rpc).toHaveBeenCalledTimes(2);
    const allParams = rpc.mock.calls.map((c) => c[1]);
    const teamCall = allParams.find((p) => p.p_link === "/team/messages/conv1");
    const clientCall = allParams.find((p) => p.p_link === "/dashboard/messages/conv1");

    expect(teamCall?.p_recipient_user_ids).toEqual(["eng2"]); // eng1 is the sender, excluded
    expect(clientCall?.p_recipient_user_ids).toEqual(["client1"]);
    expect(teamCall?.p_event_type).toBe("message.new");
    expect(teamCall?.p_priority).toBe("normal");
  });
});

describe("notifyOwnershipTransferred (Critical, founder-role-scoped — distinct from manage_projects)", () => {
  it("notifies literal founders only — not the PM (manage_projects) and not the owner (outside RBAC)", async () => {
    const { admin, rpc } = makeFakeAdmin({ ...rbacTables });

    await notifyOwnershipTransferred(admin, "newowner1");

    const [, params] = rpc.mock.calls[0]!;
    expect(params.p_priority).toBe("critical");
    expect(params.p_recipient_user_ids).toEqual(["founder1"]);
  });
});

describe("emitNotificationEvent — email gating (the 'queued email' half of the DoD)", () => {
  const baseOpts = {
    eventType: "payment.verified",
    entityType: "payments",
    entityId: "pay1",
    priority: "important" as const,
    title: "Payment verified",
    recipientUserIds: ["user1"],
  };

  it("sends email when no preference row exists (absence = enabled)", async () => {
    const { admin } = makeFakeAdmin(
      { notification_preferences: [] },
      { emailByUser: { user1: "user1@test.com" } },
    );
    await emitNotificationEvent(admin, baseOpts);
    // Recorded in the delivery queue (address looked up at send time, not passed here) — see tests/unit/email/delivery.test.ts
    expect(sendNotificationEmail).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: "user1", subject: "Payment verified" }),
    );
  });

  it("skips email when the recipient explicitly disabled it for this event type", async () => {
    const { admin } = makeFakeAdmin(
      {
        notification_preferences: [
          { user_id: "user1", channel: "email", event_type: "payment.verified", enabled: false },
        ],
      },
      { emailByUser: { user1: "user1@test.com" } },
    );
    await emitNotificationEvent(admin, baseOpts);
    expect(sendNotificationEmail).not.toHaveBeenCalled();
  });

  it("does not let a critical priority force email — only in-app is forced (06 §10)", async () => {
    const { admin } = makeFakeAdmin(
      {
        notification_preferences: [
          { user_id: "user1", channel: "email", event_type: "payment.rejected", enabled: false },
        ],
      },
      { emailByUser: { user1: "user1@test.com" } },
    );
    await emitNotificationEvent(admin, { ...baseOpts, eventType: "payment.rejected", priority: "critical" });
    expect(sendNotificationEmail).not.toHaveBeenCalled();
  });

  it("hands a recipient with no email on file to the delivery queue, which closes it out as undeliverable — without throwing", async () => {
    // The address lookup moved into the queue (migration 0049): the fan-out no longer needs it, and the queue records
    // "no address" as a permanent, un-alerted failure (tests/unit/email/delivery.test.ts).
    const { admin } = makeFakeAdmin({ notification_preferences: [] }, { emailByUser: {} });
    await expect(emitNotificationEvent(admin, baseOpts)).resolves.toBeUndefined();
    expect(sendNotificationEmail).toHaveBeenCalledTimes(1);
  });

  it("is a no-op that never calls the RPC when there are zero recipients", async () => {
    const { admin, rpc } = makeFakeAdmin({});
    await emitNotificationEvent(admin, { ...baseOpts, recipientUserIds: [] });
    expect(rpc).not.toHaveBeenCalled();
    expect(sendNotificationEmail).not.toHaveBeenCalled();
  });

  it("swallows an RPC error and never throws — a notification failure must not surface as a business-action failure", async () => {
    const admin = {
      from: () => ({
        select() { return this; }, eq() { return this; }, is() { return this; }, in() { return this; }, limit() { return this; },
        async maybeSingle() { return { data: null, error: null }; },
        then(resolve: (v: unknown) => unknown) { return Promise.resolve({ data: [], error: null }).then(resolve); },
      }),
      rpc: vi.fn(async () => ({ data: null, error: { message: "boom" } })),
      auth: { admin: { getUserById: vi.fn() } },
    } as unknown as SupabaseClient;

    await expect(emitNotificationEvent(admin, baseOpts)).resolves.toBeUndefined();
    expect(sendNotificationEmail).not.toHaveBeenCalled();
  });
});
