import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const remind = vi.fn(async (..._a: unknown[]) => {});
const overdue = vi.fn(async (..._a: unknown[]) => {});
vi.mock("@/server/notifications/domain-events", () => ({
  notifyMilestoneReviewReminder: (...a: unknown[]) => remind(...a),
  notifyMilestoneReviewOverdue: (...a: unknown[]) => overdue(...a),
}));
import { runMilestoneReminders } from "@/server/jobs/milestone-reminders";

const now = new Date("2026-10-20T12:00:00Z");
const inDays = (d: number) => new Date(now.getTime() + d * 86_400_000).toISOString();
const ms = (over: Record<string, unknown> = {}) => ({
  milestone_id: "m1", project_id: "p1", milestone_title: "Design", project_title: "Site",
  first_review_deadline: inDays(1), escalation_status: "none", ...over,
});

function fakeAdmin(rows: unknown[], o: { wins?: boolean; listError?: boolean; lead?: unknown } = {}) {
  const advance = vi.fn(async (_a: Record<string, unknown>) => ({ data: o.wins ?? true, error: null }));
  const rpc = vi.fn(async (name: string, args?: Record<string, unknown>) =>
    name === "fn_list_milestones_awaiting_review"
      ? (o.listError ? { data: null, error: { message: "boom" } } : { data: rows, error: null })
      : advance(args ?? {}));
  const from = vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: o.lead === undefined ? { value: 2 } : { value: o.lead } }) }) }) }));
  return { admin: { rpc, from } as never, advance };
}
beforeEach(() => { remind.mockClear(); overdue.mockClear(); });

describe("runMilestoneReminders", () => {
  it("nothing is sent for a milestone with plenty of time left", async () => {
    const { admin, advance } = fakeAdmin([ms({ first_review_deadline: inDays(6) })]);
    expect(await runMilestoneReminders(admin, now)).toMatchObject({ awaitingReview: 1, reminded: 0, escalated: 0 });
    expect(advance).not.toHaveBeenCalled();
  });

  it("within 2 days of the deadline: advances none -> reminded FIRST, then sends one reminder", async () => {
    const { admin, advance } = fakeAdmin([ms()]);
    const r = await runMilestoneReminders(admin, now);
    expect(advance).toHaveBeenCalledWith({ p_milestone_id: "m1", p_from: "none", p_to: "reminded" });
    expect(remind).toHaveBeenCalledTimes(1);
    expect(overdue).not.toHaveBeenCalled();
    expect(r).toMatchObject({ reminded: 1, escalated: 0 });
  });

  it("after the deadline: escalates (Critical path) and does not send a reminder", async () => {
    const { admin, advance } = fakeAdmin([ms({ first_review_deadline: inDays(-1), escalation_status: "reminded" })]);
    const r = await runMilestoneReminders(admin, now);
    expect(advance).toHaveBeenCalledWith({ p_milestone_id: "m1", p_from: "reminded", p_to: "escalated_to_founder" });
    expect(overdue).toHaveBeenCalledTimes(1);
    expect(remind).not.toHaveBeenCalled();
    expect(r).toMatchObject({ escalated: 1 });
  });

  it("does not repeat a rung already reached (an escalated milestone stays quiet)", async () => {
    const { admin, advance } = fakeAdmin([ms({ first_review_deadline: inDays(-9), escalation_status: "escalated_to_founder" })]);
    await runMilestoneReminders(admin, now);
    expect(advance).not.toHaveBeenCalled();
    expect(overdue).not.toHaveBeenCalled();
  });

  it("when another run won the compare-and-set (or the client just responded), sends NOTHING", async () => {
    const { admin } = fakeAdmin([ms()], { wins: false });
    const r = await runMilestoneReminders(admin, now);
    expect(remind).not.toHaveBeenCalled();
    expect(r.reminded).toBe(0);
  });

  it("uses the configured lead days; a garbage setting falls back to 2", async () => {
    await runMilestoneReminders(fakeAdmin([ms({ first_review_deadline: inDays(4) })], { lead: 5 }).admin, now);
    expect(remind).toHaveBeenCalledTimes(1);
    remind.mockClear();
    await runMilestoneReminders(fakeAdmin([ms({ first_review_deadline: inDays(4) })], { lead: "lots" }).admin, now);
    expect(remind).not.toHaveBeenCalled();
  });

  it("throws if the queue cannot be read, so the runner records a failure (no silent no-op)", async () => {
    await expect(runMilestoneReminders(fakeAdmin([], { listError: true }).admin, now)).rejects.toThrow(/could not list milestones/);
  });

  it("SILENCE IS NEVER APPROVAL: the job and the policy contain no approve / reject / extend / transition call", () => {
    const code = ["src/server/jobs/milestone-reminders.ts", "src/domain/projects/milestone-escalation.ts"]
      .map((f) => readFileSync(f, "utf8").split("\n").filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join("\n")).join("\n");
    expect(code).not.toMatch(/fn_respond_to_milestone|fn_transition_project_status|fn_deliver_milestone|approve|\.update\(|extend/i);
  });
});
