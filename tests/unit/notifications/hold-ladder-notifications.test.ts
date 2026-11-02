import { beforeEach, describe, expect, it, vi } from "vitest";

const emit = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/server/notifications/events", () => ({ emitNotificationEvent: (...a: unknown[]) => emit(...a) }));

import { notifyProjectHoldRung, notifyProjectOnHold } from "@/server/notifications/domain-events";

/** Table-driven fake: every query chain resolves to the rows registered for that table. */
function fakeAdmin(rows: { teamMembers: string[]; orgMembers: string[] }) {
  const table = (name: string) => {
    const data: unknown =
      name === "permissions" ? { id: "perm-1" }
      : name === "system_owners" ? [{ user_id: "owner-1" }]
      : name === "role_permissions" ? [{ role_id: "role-1" }]
      : name === "user_roles" ? [{ user_id: "manager-1" }]
      : name === "project_members" ? rows.teamMembers.map((user_id) => ({ user_id }))
      : name === "organization_members" ? rows.orgMembers.map((user_id) => ({ user_id }))
      : name === "projects" ? { organization_id: "org-1" }
      : [];
    const result = { data, error: null };
    const chain: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in"]) chain[m] = () => chain;
    chain.maybeSingle = async () => result;
    chain.then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
    return chain;
  };
  return { from: (n: string) => table(n) } as never;
}

const project = (waitingOn: "client" | "team" | "payment" | "external_dependency") => ({ id: "p1", title: "Site", waitingOn });
const managers = ["manager-1", "owner-1"];
const calls = () => emit.mock.calls.map((c) => c[1] as { eventType: string; recipientUserIds: string[]; priority: string; link: string; body: string });

beforeEach(() => emit.mockClear());

describe("notifyProjectHoldRung — who hears what", () => {
  const admin = () => fakeAdmin({ orgMembers: ["client-1", "client-2"], teamMembers: ["dev-1"] });

  it("rung 1, waiting on the client: a reminder to the client's organisation only", async () => {
    await notifyProjectHoldRung(admin(), project("client"), 1, 2.4);
    const c = calls();
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ eventType: "project.hold_reminder", recipientUserIds: ["client-1", "client-2"], link: "/dashboard/projects/p1" });
    expect(c[0]!.body).toContain("2 days");
  });

  it("a payment hold is chased with the client side", async () => {
    await notifyProjectHoldRung(admin(), project("payment"), 1, 2);
    expect(calls()[0]!.recipientUserIds).toEqual(["client-1", "client-2"]);
  });

  it("rung 1, waiting on the team: reminds the assigned team, with a team link", async () => {
    await notifyProjectHoldRung(admin(), project("team"), 1, 2);
    expect(calls()[0]).toMatchObject({ recipientUserIds: ["dev-1"], link: "/team/projects/p1" });
  });

  it("waiting on a third party with nobody assigned falls back to the managers rather than reminding nobody", async () => {
    await notifyProjectHoldRung(fakeAdmin({ orgMembers: ["client-1"], teamMembers: [] }), project("external_dependency"), 1, 2);
    expect(calls()[0]!.recipientUserIds).toEqual(managers);
  });

  it("rung 2: second reminder to the waiting party AND an escalation flag to the managers", async () => {
    await notifyProjectHoldRung(admin(), project("client"), 2, 5.1);
    const c = calls();
    expect(c.map((x) => x.eventType)).toEqual(["project.hold_reminder", "project.hold_escalated"]);
    expect(c[0]!.recipientUserIds).toEqual(["client-1", "client-2"]);
    expect(c[1]!.recipientUserIds).toEqual(managers);
    expect(c[1]!.link).toBe("/team/projects/p1");
  });

  it("rung 3: ONLY the managers are asked to decide; the client is not pinged again", async () => {
    await notifyProjectHoldRung(admin(), project("client"), 3, 10.2);
    const c = calls();
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ eventType: "project.hold_needs_review", recipientUserIds: managers });
    const everyone = c.flatMap((x) => x.recipientUserIds);
    expect(everyone).not.toContain("client-1");
    expect(everyone).not.toContain("client-2");
  });

  it("rung 3 is for the managers even when the project is waiting on the TEAM (the team is not asked to decide on itself)", async () => {
    await notifyProjectHoldRung(admin(), project("team"), 3, 10);
    expect(calls().flatMap((x) => x.recipientUserIds)).toEqual(managers);
  });

  it("the rung-3 message promises that nothing happens automatically", async () => {
    await notifyProjectHoldRung(admin(), project("client"), 3, 10);
    expect(calls()[0]!.body).toMatch(/Nothing happens automatically/);
  });
});

describe("notifyProjectOnHold — the immediate notice", () => {
  const admin = () => fakeAdmin({ orgMembers: ["client-1", "client-2"], teamMembers: ["dev-1"] });
  it("goes to the client's organisation only, never the team", async () => {
    await notifyProjectOnHold(admin(), "p1", "team");
    const c = calls();
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ eventType: "project.on_hold", recipientUserIds: ["client-1", "client-2"], link: "/dashboard/projects/p1" });
  });
  it("says it is waiting on the client's input when it is", async () => {
    await notifyProjectOnHold(admin(), "p1", "client");
    expect(calls()[0]!.body).toContain("waiting on your input");
  });
  it("names the other waiting parties plainly", async () => {
    await notifyProjectOnHold(admin(), "p1", "payment");
    expect(calls()[0]!.body).toContain("waiting on a payment");
  });
});

import { notifyMilestoneReviewOverdue, notifyMilestoneReviewReminder } from "@/server/notifications/domain-events";

describe("milestone review notifications — who hears what", () => {
  const admin = () => fakeAdmin({ orgMembers: ["client-1", "client-2"], teamMembers: ["dev-1"] });
  const m = { milestoneId: "m1", projectId: "p1", milestoneTitle: "Design", projectTitle: "Site", deadline: new Date("2026-10-27T10:00:00Z") };

  it("the reminder goes to the client's organisation only, with the deadline date", async () => {
    await notifyMilestoneReviewReminder(admin(), m);
    const c = calls();
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ eventType: "milestone.review_reminder", priority: "important", recipientUserIds: ["client-1", "client-2"], link: "/dashboard/projects/p1/milestones" });
    expect(c[0]!.body).toContain("2026-10-27");
  });

  it("overdue: a CRITICAL notice to the managers and a separate, gentler one to the client", async () => {
    await notifyMilestoneReviewOverdue(admin(), m);
    const c = calls();
    expect(c.map((x) => [x.eventType, x.priority])).toEqual([["milestone.review_overdue", "critical"], ["milestone.review_lapsed_client", "important"]]);
    expect(c[0]!.recipientUserIds).toEqual(managers);
    expect(c[1]!.recipientUserIds).toEqual(["client-1", "client-2"]);
  });

  it("says plainly that nothing was approved — to both audiences", async () => {
    await notifyMilestoneReviewOverdue(admin(), m);
    const [team, client] = calls();
    expect(team!.body).toMatch(/NOT been approved/);
    expect(client!.body).toMatch(/Nothing has been approved on your behalf/);
  });
});
